'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { audioEngine } from '@/src/lib/audio';
import {
  ArenaEngine,
  type FloatingDamageEvent,
  type HudSnapshot,
} from '@/src/lib/engine/arenaEngine';
import {
  evaluateCameraFrameCover,
  getCameraConstraints,
  type GameMode,
  type ThermalProfileId,
} from '@/src/lib/engine/rules';
import { useFirebaseAuth } from '@/src/components/providers/FirebaseProvider';
import {
  recordCloudTagEvent,
  subscribeCloudEvents,
  subscribeCloudPlayers,
  updateCloudPlayer,
} from '@/src/lib/cloudRooms';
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
  matchTimeRemaining: 180,
  weaponId: 'rifle',
  ammo: 28,
  maxAmmo: 28,
  reserveMags: 3,
  reloading: false,
  reloadProgress: 0,
  heat: 0,
  overheated: false,
  grenades: 2,
  maxGrenades: 3,
  isAiming: false,
  inCover: false,
  coverReason: 'none',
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
  offscreenArrows: [],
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
  const [autoWallCover, setAutoWallCover] = useState(true);
  const [peers, setPeers] = useState<PeerPlayer[]>([]);
  const [tagFeed, setTagFeed] = useState<Extract<NetMessage, { type: 'tag:event' }>[]>([]);
  const [roomCode, setRoomCode] = useState('SOLO');

  const { user, authReady } = useFirebaseAuth();
  const isCloudMode = searchParams.get('cloud') === '1';
  const lastCloudSyncRef = useRef<{ ts: number; score: number; hp: number; weapon: string }>({
    ts: 0,
    score: -1,
    hp: -1,
    weapon: '',
  });
  const lastCloudTagTsRef = useRef(0);
  const cloudUserRef = useRef(user);
  useEffect(() => {
    cloudUserRef.current = user;
  }, [user]);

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
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
        // Throttled Firestore score/HP sync (never per frame; >= 1.4s cadence)
        const activeUser = cloudUserRef.current;
        if (isCloudMode && activeUser && resolvedRoom !== 'SOLO') {
          const prev = lastCloudSyncRef.current;
          const now = Date.now();
          const scoreVal = Math.round(snapshot.score);
          const hpVal = Math.round(snapshot.hp);
          const changed =
            scoreVal !== prev.score ||
            hpVal !== prev.hp ||
            snapshot.weaponId !== prev.weapon;
          if (changed && now - prev.ts >= 1400) {
            lastCloudSyncRef.current = { ts: now, score: scoreVal, hp: hpVal, weapon: snapshot.weaponId };
            updateCloudPlayer(resolvedRoom, activeUser.uid, {
              score: scoreVal,
              hp: hpVal,
              weapon: snapshot.weaponId,
            }).catch(() => {});
          }
        }
      },
      onDamageNumber: (evt) => {
        setDamageNumbers((prev) => [...prev.slice(-10), evt]);
        window.setTimeout(() => {
          setDamageNumbers((prev) => prev.filter((item) => item.id !== evt.id));
        }, 880);
        // Throttled Firestore hit/tag broadcast for paired friends
        const activeUser = cloudUserRef.current;
        if (isCloudMode && activeUser && resolvedRoom !== 'SOLO') {
          const now = Date.now();
          if (evt.isCrit || now - lastCloudTagTsRef.current >= 900) {
            lastCloudTagTsRef.current = now;
            recordCloudTagEvent(resolvedRoom, activeUser, {
              attackerName: effectiveLoadout.playerName,
              targetLabel: evt.label || (evt.isCrit ? 'WEAK POINT' : 'DRONE'),
              damage: evt.value,
              isCrit: evt.isCrit,
            }).catch(() => {});
          }
        }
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

  // Subscribe to live Firestore squad roster & tag events when in a cloud match
  useEffect(() => {
    if (!isCloudMode || !authReady || !user || !roomCode || roomCode === 'SOLO') return;
    const unsubPlayers = subscribeCloudPlayers(
      roomCode,
      (cloudList) => {
        const mapped: PeerPlayer[] = cloudList
          .map((p) => ({
            id: p.uid,
            name: p.name,
            team: p.team,
            score: p.score,
            hp: p.hp,
            weapon: p.weapon,
            beamHex: p.beamHex,
            avatarId: p.avatarId,
            photoUrl: p.photoUrl || undefined,
            slotIndex: p.slotIndex,
            isHost: p.isHost,
            ready: p.ready,
            lastSeen: Date.now(),
          }))
          .sort((a, b) => b.score - a.score);
        setPeers(mapped);
      },
      () => {}
    );
    const unsubEvents = subscribeCloudEvents(
      roomCode,
      (events) => {
        setTagFeed(
          events.slice(0, 4).map((ev) => ({
            type: 'tag:event',
            room: roomCode,
            attackerId: ev.attackerUid,
            attackerName: ev.attackerName,
            targetLabel: ev.targetLabel,
            damage: ev.damage,
            isCrit: ev.isCrit,
            ts: ev.createdAt?.toMillis?.() || Date.now(),
          }))
        );
      },
      () => {}
    );
    return () => {
      unsubPlayers();
      unsubEvents();
    };
  }, [isCloudMode, authReady, user, roomCode]);

  // Zero-heat rear camera close-wall cover detector (tiny 16x12 sample every 400ms)
  useEffect(() => {
    if (!hud.cameraActive || !autoWallCover || hud.state !== 'playing') {
      engineRef.current?.setCameraCover(false);
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 12;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      try {
        ctx.drawImage(video, 0, 0, 16, 12);
        const data = ctx.getImageData(0, 0, 16, 12).data;
        const count = 16 * 12;
        const lums = new Float32Array(count);
        let sum = 0;
        for (let i = 0; i < count; i++) {
          const lum = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114;
          lums[i] = lum;
          sum += lum;
        }
        const mean = sum / count;
        let sq = 0;
        let edgeSum = 0;
        let edgeCount = 0;
        for (let y = 0; y < 12; y++) {
          for (let x = 0; x < 16; x++) {
            const idx = y * 16 + x;
            const d = lums[idx] - mean;
            sq += d * d;
            if (x < 15) {
              edgeSum += Math.abs(lums[idx] - lums[idx + 1]);
              edgeCount++;
            }
          }
        }
        const stdDev = Math.sqrt(sq / count);
        const edgeMean = edgeSum / Math.max(1, edgeCount);
        engineRef.current?.setCameraCover(evaluateCameraFrameCover(stdDev, edgeMean));
      } catch {
        // Ignore frame read failures
      }
    }, 400);

    return () => {
      window.clearInterval(timer);
      engineRef.current?.setCameraCover(false);
    };
  }, [hud.cameraActive, autoWallCover, hud.state]);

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
        autoWallCover={autoWallCover}
        onToggleAutoWallCover={() => setAutoWallCover((v) => !v)}
        onToggleMute={handleToggleMute}
        onStart={() => engineRef.current?.startGame()}
        onPauseToggle={() => engineRef.current?.togglePause()}
        onCalibrate={() => engineRef.current?.calibrateCenter()}
        onSwitchWeapon={handleSwitchWeapon}
        onReload={() => engineRef.current?.triggerReload()}
        onGrenade={() => engineRef.current?.throwGrenade()}
        onAimToggle={() => engineRef.current?.toggleAiming()}
        onCoverToggle={() => engineRef.current?.toggleManualCover()}
        onEmp={() => engineRef.current?.triggerEmp()}
        onFireDown={() => engineRef.current?.setFireHeld(true)}
        onFireUp={() => engineRef.current?.setFireHeld(false)}
        onThermalChange={handleThermalChange}
        onRequestGyro={handleRequestGyro}
      />
    </div>
  );
}
