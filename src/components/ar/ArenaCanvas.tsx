'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { audioEngine } from '@/src/lib/audio';
import {
  ArenaEngine,
  type FloatingDamageEvent,
  type HudSnapshot,
} from '@/src/lib/engine/arenaEngine';
import { getCameraConstraints, type GameMode, type ThermalProfileId } from '@/src/lib/engine/rules';
import {
  getOrCreatePlayerId,
  loadRoomSession,
  roomNetcode,
  type NetMessage,
  type PeerPlayer,
} from '@/src/lib/netcode';
import { BEAM_COLORS, loadLoadout, saveLoadout, type LoadoutConfig, type WeaponId } from '@/src/lib/weapons';
import HudOverlay from './HudOverlay';

const INITIAL_HUD: HudSnapshot = {
  state: 'title',
  hp: 100,
  maxHp: 100,
  shield: 50,
  maxShield: 50,
  wave: 1,
  isBossWave: false,
  score: 0,
  bestScore: 0,
  enemiesLeft: 0,
  combo: 1,
  kills: 0,
  weaponId: 'rifle',
  ammo: 36,
  maxAmmo: 36,
  reloading: false,
  heat: 0,
  overheated: false,
  empCooldown: 0,
  empMaxCooldown: 8,
  lockedTargetName: null,
  recoilBloom: 0,
  hitMarkerKind: 'none',
  hitMarkerSeq: 0,
  damageFlash: 0,
  damageDirAngle: null,
  damageDirSeq: 0,
  thermalProfile: 'eco',
  cameraActive: false,
  gyroActive: false,
  bannerText: null,
  bossName: null,
  bossHpRatio: 0,
  bossWeakPoints: 0,
  enemyBars: [],
};

export default function ArenaCanvas() {
  const searchParams = useSearchParams();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<ArenaEngine | null>(null);

  const [loadout, setLoadout] = useState<LoadoutConfig>(() => loadLoadout());
  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    thermalProfile: loadLoadout().thermalProfile,
    weaponId: loadLoadout().primaryWeapon,
  }));
  const [damageNumbers, setDamageNumbers] = useState<FloatingDamageEvent[]>([]);
  const [muted, setMuted] = useState(false);
  const [peers, setPeers] = useState<PeerPlayer[]>([]);
  const [tagFeed, setTagFeed] = useState<Extract<NetMessage, { type: 'tag:event' }>[]>([]);
  const [roomCode, setRoomCode] = useState('SOLO');

  const stopCameraTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCameraForProfile = useCallback(
    async (profileId: ThermalProfileId) => {
      stopCameraTracks();
      const constraints = getCameraConstraints(profileId);
      if (!constraints || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        engineRef.current?.setCameraActive(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        engineRef.current?.setCameraActive(true);
      } catch {
        // Gracefully stay in Arena Sim mode when camera is denied or unavailable
        engineRef.current?.setCameraActive(false);
      }
    },
    [stopCameraTracks]
  );

  // Mount Three.js engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const currentLoadout = loadLoadout();
    setLoadout(currentLoadout);
    const paramThermal = searchParams.get('thermal');
    const resolvedThermal: ThermalProfileId =
      paramThermal === 'eco' ||
      paramThermal === 'balanced' ||
      paramThermal === 'hd' ||
      paramThermal === 'sim'
        ? paramThermal
        : currentLoadout.thermalProfile;
    const effectiveLoadout: LoadoutConfig = { ...currentLoadout, thermalProfile: resolvedThermal };

    const paramRoom = searchParams.get('room');
    const savedSession = loadRoomSession();
    const resolvedRoom = (paramRoom || savedSession?.roomCode || 'SOLO').toUpperCase().slice(0, 4);
    const resolvedMode: GameMode =
      searchParams.get('mode') === 'ffa'
        ? 'ffa'
        : searchParams.get('mode') === 'teams'
          ? 'teams'
          : savedSession?.mode || 'solo';
    setRoomCode(resolvedRoom);

    document.body.dataset.state = 'title';

    const engine = new ArenaEngine(container, effectiveLoadout, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onDamageNumber: (evt) => {
        setDamageNumbers((prev) => [...prev.slice(-10), evt]);
        window.setTimeout(() => {
          setDamageNumbers((prev) => prev.filter((item) => item.id !== evt.id));
        }, 880);
      },
    });
    engineRef.current = engine;

    // Connect room pairing layer (BroadcastChannel + optional WebSocket relay)
    const unsubPeers = roomNetcode.subscribePeers(setPeers);
    const unsubTags = roomNetcode.subscribeTags((msg) => {
      setTagFeed((prev) => [msg, ...prev].slice(0, 4));
    });
    roomNetcode.join({
      roomCode: resolvedRoom,
      mode: resolvedMode,
      player: {
        id: getOrCreatePlayerId(),
        name: effectiveLoadout.playerName,
        team: resolvedMode === 'teams' ? savedSession?.team || 'alpha' : 'ffa',
        score: 0,
        hp: 100,
        weapon: effectiveLoadout.primaryWeapon,
        beamHex: BEAM_COLORS[effectiveLoadout.beamColor].hex,
        lastSeen: Date.now(),
      },
    });

    const autostart = searchParams.get('autostart') === '1';
    if (autostart) {
      // In autostart mode avoid stalling on permission prompt unless camera requested
      engine.setCameraActive(false);
      engine.startGame();
    } else if (resolvedThermal !== 'sim') {
      startCameraForProfile(resolvedThermal);
    }

    return () => {
      unsubPeers();
      unsubTags();
      roomNetcode.leave();
      stopCameraTracks();
      engine.dispose();
      engineRef.current = null;
      document.body.dataset.state = '';
    };
    // Mount once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = !audioEngine.isMuted();
    audioEngine.setMuted(next);
    setMuted(next);
  }, []);

  const handleThermalChange = useCallback(
    (id: ThermalProfileId) => {
      const nextLoadout = { ...loadout, thermalProfile: id };
      setLoadout(nextLoadout);
      saveLoadout(nextLoadout);
      engineRef.current?.setThermalProfile(id);
      startCameraForProfile(id);
    },
    [loadout, startCameraForProfile]
  );

  const handleRequestGyro = useCallback(async () => {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      return;
    }
    const devOri = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOri.requestPermission === 'function') {
      try {
        const res = await devOri.requestPermission();
        if (res === 'granted') {
          engineRef.current?.setGyroEnabled(true);
        }
      } catch {
        // Fallback stays touch/mouse
      }
    } else {
      engineRef.current?.setGyroEnabled(true);
    }
  }, []);

  const handleSwitchWeapon = useCallback((id: WeaponId) => {
    engineRef.current?.switchWeapon(id);
  }, []);

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#090d12]">
      {/* Rear Camera Feed Layer (behind transparent WebGL canvas) */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`fixed inset-0 w-full h-full object-cover z-0 transition-opacity duration-200 ${
          hud.cameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Transparent WebGL AR Canvas Container */}
      <div
        ref={mountRef}
        data-testid="ar-canvas-mount"
        className="fixed inset-0 z-10 w-full h-full"
      />

      {/* HUD & Controls Overlay */}
      <HudOverlay
        hud={hud}
        damageNumbers={damageNumbers}
        roomCode={roomCode}
        peers={peers}
        tagFeed={tagFeed}
        beamColor={loadout.beamColor}
        muted={muted}
        onToggleMute={handleToggleMute}
        onStart={() => engineRef.current?.startGame()}
        onPauseToggle={() => engineRef.current?.togglePause()}
        onCalibrate={() => engineRef.current?.calibrateCenter()}
        onSwitchWeapon={handleSwitchWeapon}
        onReload={() => engineRef.current?.triggerReload()}
        onEmp={() => engineRef.current?.triggerEmp()}
        onFireDown={() => engineRef.current?.setFireHeld(true)}
        onFireUp={() => engineRef.current?.setFireHeld(false)}
        onThermalChange={handleThermalChange}
        onRequestGyro={handleRequestGyro}
      />
    </div>
  );
}
