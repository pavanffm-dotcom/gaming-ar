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
  buildRearCameraConstraintCandidates,
  evaluateCameraFrameCover,
  getCameraConstraints,
  pickRearCameraDeviceId,
  type GameMode,
  type ThermalProfileId,
} from '@/src/lib/engine/rules';
import { useFirebaseAuth } from '@/src/components/providers/FirebaseProvider';
import {
  activateCloudMatch,
  finishCloudMatch,
  recordCloudTagEvent,
  sendCloudPvpHit,
  subscribeCloudEvents,
  subscribeCloudPlayers,
  subscribeCloudRoom,
  subscribeIncomingPvpHits,
  updateCloudPlayer,
  type CloudPlayerDoc,
  type CloudRoomDoc,
} from '@/src/lib/cloudRooms';
import {
  applyIncomingPvpHit,
  canDealPvpDamage,
  computeCountdownRemaining,
  determineMatchWinner,
  evaluatePersonOcclusion,
  type PersonOcclusionResult,
} from '@/src/lib/engine/pvpRules';
import {
  getOrCreatePlayerId,
  loadRoomSession,
  roomNetcode,
  type NetMessage,
  type PeerPlayer,
} from '@/src/lib/netcode';
import {
  detectPersonInVideoFrame,
  getPersonDetectorStatus,
  preloadPersonDetector,
  type DetectorStatus,
} from '@/src/lib/personDetector';
import { recordMatchStats } from '@/src/lib/userProfile';
import {
  BEAM_COLORS,
  computeEffectiveWeapon,
  loadLoadout,
  saveLoadout,
  type LoadoutConfig,
  type WeaponId,
} from '@/src/lib/weapons';
import HudOverlay from './HudOverlay';
import PvpMatchOverlay from './PvpMatchOverlay';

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
  const [cloudRoom, setCloudRoom] = useState<CloudRoomDoc | null>(null);
  const [cloudPlayers, setCloudPlayers] = useState<CloudPlayerDoc[]>([]);
  const [countdownLeft, setCountdownLeft] = useState(0);
  const [occlusion, setOcclusion] = useState<PersonOcclusionResult | null>(null);
  const [selectedTargetUid, setSelectedTargetUid] = useState('');
  const [tagBusy, setTagBusy] = useState(false);
  const [lastTagStatus, setLastTagStatus] = useState<string | null>(null);
  const [detectorStatus, setDetectorStatus] = useState<DetectorStatus>('idle');
  const [isPvpMode, setIsPvpMode] = useState(() => {
    const modeParam = searchParams.get('mode');
    return searchParams.get('cloud') === '1' || modeParam === 'ffa' || modeParam === 'teams';
  });

  const { user, profile, authReady } = useFirebaseAuth();
  const isCloudMode = searchParams.get('cloud') === '1';
  const lastPvpFireMsRef = useRef(0);
  const wallCoverRef = useRef(false);
  useEffect(() => {
    wallCoverRef.current = hud.inCover;
  }, [hud.inCover]);
  const lastCloudSyncRef = useRef<{ ts: number; score: number; hp: number; weapon: string }>({
    ts: 0,
    score: -1,
    hp: -1,
    weapon: '',
  });
  const lastCloudTagTsRef = useRef(0);
  const processedHitIdsRef = useRef<Set<string>>(new Set());
  const selfHpRef = useRef(100);
  const selfAliveRef = useRef(true);
  const statsRecordedRef = useRef(false);
  const finishTriggeredRef = useRef(false);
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
      const baseConstraints = getCameraConstraints(profileId);
      if (
        !baseConstraints ||
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        engineRef.current?.setCameraActive(false);
        return;
      }

      const tryAcquire = async (constraintsList: MediaStreamConstraints[]): Promise<MediaStream | null> => {
        for (const constraints of constraintsList) {
          try {
            return await navigator.mediaDevices.getUserMedia(constraints);
          } catch {
            // Try next rear-camera candidate
          }
        }
        return null;
      };

      // Step 1: Strictly request rear/back camera (exact: 'environment') first
      let stream = await tryAcquire(buildRearCameraConstraintCandidates(profileId));
      if (!stream) {
        engineRef.current?.setCameraActive(false);
        return;
      }

      // Step 2: Verify the opened lens is NOT the front/selfie camera; if it is, enumerate
      // unlocked devices and immediately switch to the real back camera deviceId.
      const activeTrack = stream.getVideoTracks()[0];
      const settings = activeTrack?.getSettings?.();
      if (settings?.facingMode === 'user' && navigator.mediaDevices.enumerateDevices) {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const rearId = pickRearCameraDeviceId(devices, settings.deviceId);
          if (rearId) {
            const rearStream = await tryAcquire(
              buildRearCameraConstraintCandidates(profileId, rearId).slice(0, 2)
            );
            if (rearStream) {
              stream.getTracks().forEach((t) => t.stop());
              stream = rearStream;
            }
          }
        } catch {
          // Keep existing stream if device enumeration is restricted
        }
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      engineRef.current?.setCameraActive(true);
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
    const pvpActive = isCloudMode || resolvedMode === 'ffa' || resolvedMode === 'teams';
    setIsPvpMode(pvpActive);
    setRoomCode(resolvedRoom);

    document.body.dataset.state = 'title';

    const engine = new ArenaEngine(
      container,
      effectiveLoadout,
      {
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
          // Throttled Firestore hit/tag broadcast for paired friends (Solo fallback only)
          const activeUser = cloudUserRef.current;
          if (!pvpActive && isCloudMode && activeUser && resolvedRoom !== 'SOLO') {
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
      },
      { pvpMode: pvpActive }
    );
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

  // Subscribe to live Firestore room, roster, tag feed, and incoming PvP hits
  useEffect(() => {
    if (!isCloudMode || !authReady || !user || !roomCode || roomCode === 'SOLO') return;
    const unsubRoom = subscribeCloudRoom(
      roomCode,
      (docData) => {
        setCloudRoom(docData);
        if (docData?.status === 'finished' && !statsRecordedRef.current) {
          statsRecordedRef.current = true;
          const self = cloudPlayers.find((p) => p.uid === user.uid);
          void recordMatchStats(user.uid, {
            won: docData.winnerUid === user.uid,
            kills: self?.kills ?? hud.kills,
            score: self?.score ?? hud.score,
            previousBestScore: profile?.bestScore ?? 0,
          });
        }
      },
      () => {}
    );
    const unsubPlayers = subscribeCloudPlayers(
      roomCode,
      (cloudList) => {
        setCloudPlayers(cloudList);
        const me = cloudList.find((p) => p.uid === user.uid);
        if (me) {
          selfHpRef.current = me.hp;
          selfAliveRef.current = me.alive;
        }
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
    const unsubHits = subscribeIncomingPvpHits(
      roomCode,
      user.uid,
      (hits) => {
        hits.forEach((hit) => {
          const outcome = applyIncomingPvpHit(
            selfHpRef.current,
            selfAliveRef.current,
            processedHitIdsRef.current,
            hit
          );
          if (!outcome.applied) return;
          processedHitIdsRef.current.add(hit.id);
          selfHpRef.current = outcome.nextHp;
          selfAliveRef.current = outcome.nextAlive;
          audioEngine.playPlayerHurt(false);
          updateCloudPlayer(roomCode, user.uid, {
            hp: outcome.nextHp,
            alive: outcome.nextAlive,
            ...(outcome.eliminatedNow
              ? {
                  eliminatedByUid: hit.attackerUid,
                  eliminatedByName: hit.attackerName,
                }
              : {}),
          }).catch(() => {});
        });
      },
      () => {}
    );
    return () => {
      unsubRoom();
      unsubPlayers();
      unsubEvents();
      unsubHits();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCloudMode, authReady, user, roomCode]);

  // Tick synchronized 10s hide countdown & flip room countdown -> playing when complete
  useEffect(() => {
    if (!isCloudMode || !cloudRoom || cloudRoom.status !== 'countdown') {
      return;
    }
    const tick = () => {
      const rem = computeCountdownRemaining(cloudRoom.matchStartAtMs, Date.now());
      setCountdownLeft(rem);
      if (rem <= 0) {
        void activateCloudMatch(cloudRoom.code);
      }
    };
    const initTimer = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 250);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
    };
  }, [isCloudMode, cloudRoom]);

  // Auto-finish cloud PvP match when <= 1 survivor remains
  useEffect(() => {
    if (
      !isCloudMode ||
      !cloudRoom ||
      cloudRoom.status !== 'playing' ||
      cloudPlayers.length < 2 ||
      finishTriggeredRef.current
    ) {
      return;
    }
    const alive = cloudPlayers.filter((p) => p.alive && p.hp > 0);
    if (alive.length <= 1) {
      const winner = determineMatchWinner(cloudPlayers);
      if (winner) {
        finishTriggeredRef.current = true;
        void finishCloudMatch(cloudRoom.code, { uid: winner.uid, name: winner.name });
      }
    }
  }, [isCloudMode, cloudRoom, cloudPlayers]);

  // Live on-device coco-ssd person + real-world object occlusion detection for PvP AR matches
  useEffect(() => {
    if (!isPvpMode || !hud.cameraActive) {
      return;
    }
    let active = true;
    let inFlight = false;
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 256;
    sampleCanvas.height = 192;
    let timer: number | null = null;

    const initStatusTimer = window.setTimeout(() => {
      if (active) {
        setDetectorStatus(getPersonDetectorStatus() === 'ready' ? 'ready' : 'loading');
      }
    }, 0);

    void preloadPersonDetector().then((ready) => {
      if (!active) return;
      setDetectorStatus(ready ? 'ready' : 'failed');
      if (!ready) return;

      const runDetect = async () => {
        if (!active || inFlight) return;
        const video = videoRef.current;
        if (!video) return;
        inFlight = true;
        try {
          const boxes = await detectPersonInVideoFrame(video, sampleCanvas);
          if (!active) return;
          setOcclusion(
            evaluatePersonOcclusion({
              detections: boxes,
              wallCoverActive: wallCoverRef.current,
            })
          );
        } finally {
          inFlight = false;
        }
      };

      void runDetect();
      timer = window.setInterval(() => void runDetect(), 380);
    });

    return () => {
      active = false;
      window.clearTimeout(initStatusTimer);
      if (timer) window.clearInterval(timer);
    };
  }, [isPvpMode, hud.cameraActive]);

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

  const handleFirePvpTag = useCallback(async () => {
    if (!isPvpMode) return;
    const now = Date.now();
    if (now - lastPvpFireMsRef.current < 260) return;
    lastPvpFireMsRef.current = now;

    // Strictly block damage unless an exposed real human is clearly visible and unblocked on camera
    if (!canDealPvpDamage(occlusion)) {
      const blockMsg = occlusion?.blocked
        ? `BLOCKED BY ${occlusion.blockedBy || 'COVER'} · 0 DMG`
        : detectorStatus === 'loading'
          ? 'AI LOADING · HOLD AIM'
          : !hud.cameraActive
            ? 'CAMERA OFF · 0 DMG'
            : 'NO PERSON IN SIGHT · 0 DMG';
      setLastTagStatus(blockMsg);
      window.setTimeout(() => setLastTagStatus(null), 1200);
      return;
    }

    if (!isCloudMode || !user || !cloudRoom || cloudRoom.status !== 'playing') {
      const isCrit = Boolean(occlusion?.isHeadshot);
      const eff = computeEffectiveWeapon(hud.weaponId, loadout.attachments);
      const dmg = Math.max(10, Math.min(200, Math.round(eff.damage * (isCrit ? 1.5 : 1))));
      audioEngine.playHit(isCrit, false);
      setLastTagStatus(`${isCrit ? 'HEADSHOT' : 'TARGET HIT'} -${dmg}`);
      window.setTimeout(() => setLastTagStatus(null), 1200);
      return;
    }

    const selfPlayer = cloudPlayers.find((p) => p.uid === user.uid);
    if (selfPlayer && !selfPlayer.alive) return;

    const opponents = cloudPlayers.filter((p) => {
      if (p.uid === user.uid || !p.alive) return false;
      if (cloudRoom.mode === 'teams' && selfPlayer) return p.team !== selfPlayer.team;
      return true;
    });
    const target = opponents.find((o) => o.uid === selectedTargetUid) || opponents[0];
    if (!target) return;

    const eff = computeEffectiveWeapon(hud.weaponId, loadout.attachments);
    const isCrit = Boolean(occlusion?.isHeadshot);
    const dmg = Math.max(10, Math.min(200, Math.round(eff.damage * (isCrit ? 1.5 : 1))));

    setTagBusy(true);
    try {
      audioEngine.playShot(hud.weaponId);
      audioEngine.playHit(isCrit, false);
      await sendCloudPvpHit(cloudRoom.code, user, {
        attackerName: loadout.playerName,
        targetUid: target.uid,
        weapon: hud.weaponId,
        damage: dmg,
        isCrit,
      });
      await recordCloudTagEvent(cloudRoom.code, user, {
        attackerName: loadout.playerName,
        targetLabel: target.name,
        damage: dmg,
        isCrit,
      });
      const willElim = target.hp - dmg <= 0;
      if (selfPlayer) {
        await updateCloudPlayer(cloudRoom.code, user.uid, {
          score: selfPlayer.score + (willElim ? 250 : 50),
          ...(willElim ? { kills: selfPlayer.kills + 1 } : {}),
        });
      }
      setLastTagStatus(
        willElim
          ? `ELIMINATED ${target.name}!`
          : `HIT ${target.name} -${dmg}${isCrit ? ' HEADSHOT' : ''}`
      );
      window.setTimeout(() => setLastTagStatus(null), 1600);
    } catch {
      setLastTagStatus('Tag failed — check connection');
    } finally {
      setTagBusy(false);
    }
  }, [
    isPvpMode,
    isCloudMode,
    user,
    cloudRoom,
    cloudPlayers,
    occlusion,
    detectorStatus,
    hud.cameraActive,
    selectedTargetUid,
    hud.weaponId,
    loadout.attachments,
    loadout.playerName,
  ]);

  return (
    <div className="fixed inset-0 w-full h-full overflow-hidden bg-[#090d12]">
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
        isPvpMode={isPvpMode}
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
        onFireDown={() => {
          engineRef.current?.setFireHeld(true);
          if (isPvpMode) {
            void handleFirePvpTag();
          }
        }}
        onFireUp={() => engineRef.current?.setFireHeld(false)}
        onThermalChange={handleThermalChange}
        onRequestGyro={handleRequestGyro}
      />

      {/* Real-World PvP Overlay (Countdown, Live Person & Object Cover Detection, Tag, Victory Podium) */}
      {isPvpMode && (
        <PvpMatchOverlay
          cloudRoom={cloudRoom}
          cloudPlayers={cloudPlayers}
          selfUid={user?.uid || ''}
          countdownLeft={cloudRoom?.status === 'countdown' ? countdownLeft : 0}
          occlusion={hud.cameraActive ? occlusion : null}
          detectorStatus={detectorStatus}
          cameraActive={hud.cameraActive}
          selectedTargetUid={selectedTargetUid}
          onSelectTarget={setSelectedTargetUid}
          onFireTag={() => void handleFirePvpTag()}
          tagBusy={tagBusy}
          lastTagStatus={lastTagStatus}
        />
      )}
    </div>
  );
}
