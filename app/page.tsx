'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Check,
  ChevronRight,
  Cloud,
  Copy,
  Crosshair,
  ExternalLink,
  Home,
  Lock,
  LogIn,
  MapPin,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Thermometer,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import LobbyBackdropStage from '@/src/components/lobby/LobbyBackdropStage';
import SafetyModal from '@/src/components/lobby/SafetyModal';
import { useFirebaseAuth } from '@/src/components/providers/FirebaseProvider';
import AccountCard from '@/src/components/ui/AccountCard';
import FullscreenButton from '@/src/components/ui/FullscreenButton';
import {
  createCloudRoom,
  joinCloudRoom,
  startCloudCountdown,
  subscribeCloudPlayers,
  subscribeCloudRoom,
  updateCloudPlayer,
  type CloudPlayerDoc,
  type CloudRoomDoc,
} from '@/src/lib/cloudRooms';
import { auth } from '@/src/lib/firebase';
import { sanitizePasscode } from '@/src/lib/engine/pvpRules';
import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  THERMAL_PROFILES,
  type GameMode,
  type ThermalProfileId,
} from '@/src/lib/engine/rules';
import { createRoomSession, roomNetcode, type PeerPlayer } from '@/src/lib/netcode';
import {
  AVATAR_ORDER,
  AVATAR_PRESETS,
  getPlayerInitials,
  sanitizeDisplayName,
  type AvatarId,
  type SquadOccupant,
} from '@/src/lib/squadSlots';
import {
  BEAM_COLORS,
  computeEffectiveWeapon,
  DEFAULT_LOADOUT,
  loadLoadout,
  saveLoadout,
  WEAPON_CATALOG,
  WEAPON_ORDER,
  type LoadoutConfig,
  type WeaponId,
} from '@/src/lib/weapons';

const GunPreviewCanvas = dynamic(() => import('@/src/components/ar/GunPreviewCanvas'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center text-xs font-mono text-slate-400">
      Loading 3D Blaster...
    </div>
  ),
});

const MODE_OPTIONS: { id: GameMode; label: string; sub: string; cap: number }[] = [
  { id: 'solo', label: 'Solo Practice', sub: 'Bot Practice · AR Waves', cap: 1 },
  { id: 'ffa', label: '1v1 / Free-For-All', sub: 'Real Players · Zero Bots', cap: 4 },
  { id: 'teams', label: '3v3 Teams', sub: 'Alpha vs Bravo · Zero Bots', cap: 6 },
];

type ActiveModal = 'none' | 'mode' | 'guns' | 'profile' | 'slot' | 'safety';

export default function LobbyPage() {
  const router = useRouter();
  const {
    user,
    profile,
    authReady,
    authBusy,
    authError,
    isEmbeddedPreview,
    signInWithGoogle,
    signInWithGoogleRedirect,
    resetAuthBusy,
    updateCloudProfile,
    clearAuthError,
  } = useFirebaseAuth();

  const [loadout, setLoadout] = useState<LoadoutConfig>(DEFAULT_LOADOUT);
  const [mode, setMode] = useState<GameMode>('solo');
  const [hydrated, setHydrated] = useState(false);

  // Active room pairing state
  const [roomCode, setRoomCode] = useState<string>('');
  const [roomPasscode, setRoomPasscode] = useState<string>('');
  const [isCloudRoom, setIsCloudRoom] = useState(false);
  const [cloudRoom, setCloudRoom] = useState<CloudRoomDoc | null>(null);
  const [cloudPlayers, setCloudPlayers] = useState<CloudPlayerDoc[]>([]);
  const [localPeers, setLocalPeers] = useState<PeerPlayer[]>([]);
  const [selfPlayerId, setSelfPlayerId] = useState<string>('');
  const [localHostId, setLocalHostId] = useState<string>('');

  // Modal controls
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [slotStep, setSlotStep] = useState<'choose' | 'join'>('choose');
  const [joinInput, setJoinInput] = useState('');
  const [createPassInput, setCreatePassInput] = useState('');
  const [joinPassInput, setJoinPassInput] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const launchedRef = useRef(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = loadLoadout();
      setLoadout(saved);
      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const paramMode = params?.get('mode');
      if (paramMode === 'ffa' || paramMode === 'teams' || paramMode === 'solo') {
        setMode(paramMode);
      }
      const paramRoom = params?.get('room');
      const cleaned = paramRoom ? normalizeRoomCode(paramRoom) : '';
      if (isValidRoomCode(cleaned)) {
        setJoinInput(cleaned);
        setSlotStep('join');
        setActiveModal('slot');
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Reflect signed-in Firestore profile immediately into lobby HUD
  useEffect(() => {
    if (!hydrated || !profile) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setLoadout((prev) => {
        const next: LoadoutConfig = {
          ...prev,
          playerName: profile.displayName || prev.playerName,
          avatarId: profile.avatarId || prev.avatarId,
          primaryWeapon: profile.primaryWeapon || prev.primaryWeapon,
          beamColor: profile.beamColor || prev.beamColor,
          thermalProfile: profile.thermalProfile || prev.thermalProfile,
        };
        saveLoadout(next);
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [hydrated, profile]);

  // Cloud room listener when active
  useEffect(() => {
    if (!isCloudRoom || !roomCode || !authReady || !user) return;
    const unsubRoom = subscribeCloudRoom(
      roomCode,
      (docData) => {
        setCloudRoom(docData);
        if (docData?.passcode) {
          setRoomPasscode(docData.passcode);
        }
        if (docData?.mode === 'ffa' || docData?.mode === 'teams') {
          setMode(docData.mode);
        }
        if (
          docData &&
          (docData.status === 'countdown' || docData.status === 'playing') &&
          !launchedRef.current
        ) {
          launchedRef.current = true;
          createRoomSession(docData.mode, loadout.playerName, docData.code);
          router.push(
            `/play?room=${docData.code}&mode=${docData.mode}&thermal=${loadout.thermalProfile}&cloud=1`
          );
        }
      },
      () => {}
    );
    const unsubPlayers = subscribeCloudPlayers(
      roomCode,
      (list) => setCloudPlayers(list),
      () => {}
    );
    return () => {
      unsubRoom();
      unsubPlayers();
    };
  }, [isCloudRoom, roomCode, authReady, user, router, loadout.playerName, loadout.thermalProfile]);

  // Same-browser BroadcastChannel fallback listener when local room is active
  useEffect(() => {
    if (!hydrated || isCloudRoom || !roomCode || !isValidRoomCode(roomCode)) return;
    const session = createRoomSession(mode === 'solo' ? 'ffa' : mode, loadout.playerName, roomCode);
    queueMicrotask(() => setSelfPlayerId(session.playerId));

    const unsubPeers = roomNetcode.subscribePeers(setLocalPeers);
    const unsubStart = roomNetcode.subscribeMatchStart((msg) => {
      if (launchedRef.current) return;
      launchedRef.current = true;
      router.push(`/play?room=${msg.room}&mode=${msg.mode}&thermal=${loadout.thermalProfile}`);
    });

    roomNetcode.join({
      roomCode: session.roomCode,
      mode: mode === 'solo' ? 'ffa' : mode,
      player: {
        id: session.playerId,
        name: loadout.playerName,
        team: mode === 'teams' ? 'alpha' : 'ffa',
        score: 0,
        hp: 100,
        weapon: loadout.primaryWeapon,
        beamHex: BEAM_COLORS[loadout.beamColor].hex,
        avatarId: loadout.avatarId,
        isHost: localHostId === session.playerId,
        ready: true,
        lastSeen: Date.now(),
      },
    });

    return () => {
      unsubPeers();
      unsubStart();
      roomNetcode.leave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, isCloudRoom, roomCode, localHostId]);

  const syncProfileToRoom = (next: LoadoutConfig) => {
    if (!roomCode) return;
    if (isCloudRoom && user) {
      updateCloudPlayer(roomCode, user.uid, {
        name: next.playerName,
        avatarId: next.avatarId,
        weapon: next.primaryWeapon,
        beamHex: BEAM_COLORS[next.beamColor].hex,
      }).catch(() => {});
    } else {
      roomNetcode.updateSelf({
        name: next.playerName,
        avatarId: next.avatarId,
        weapon: next.primaryWeapon,
        beamHex: BEAM_COLORS[next.beamColor].hex,
      });
    }
  };

  const handleSelectWeapon = (id: WeaponId) => {
    const next = { ...loadout, primaryWeapon: id };
    setLoadout(next);
    saveLoadout(next);
    syncProfileToRoom(next);
    void updateCloudProfile({ primaryWeapon: id });
  };

  const handleSelectAvatar = (id: AvatarId) => {
    const next = { ...loadout, avatarId: id };
    setLoadout(next);
    saveLoadout(next);
    syncProfileToRoom(next);
    void updateCloudProfile({ avatarId: id });
  };

  const handleNameChange = (val: string) => {
    const next = { ...loadout, playerName: sanitizeDisplayName(val, 'Agent-01').slice(0, 16) };
    setLoadout(next);
    saveLoadout(next);
  };

  const handleThermalSelect = (id: ThermalProfileId) => {
    const next = { ...loadout, thermalProfile: id };
    setLoadout(next);
    saveLoadout(next);
    void updateCloudProfile({ thermalProfile: id });
  };

  const openSlotModal = () => {
    setModalError(null);
    clearAuthError();
    setSlotStep('choose');
    setActiveModal('slot');
  };

  const handleCreateCloudMatch = async () => {
    setModalError(null);
    const cleanPin = sanitizePasscode(createPassInput);
    if (createPassInput.trim().length > 0 && cleanPin.length !== 4) {
      setModalError('Room password must be 4 digits (or leave empty for open room).');
      return;
    }
    setBusyAction(true);
    try {
      const activeUser = user || auth.currentUser || (await signInWithGoogle());
      if (!activeUser) {
        return;
      }
      const targetMode: GameMode = mode === 'teams' ? 'teams' : 'ffa';
      const created = await createCloudRoom({
        user: activeUser,
        mode: targetMode,
        name: loadout.playerName,
        avatarId: loadout.avatarId,
        weapon: loadout.primaryWeapon,
        beamHex: BEAM_COLORS[loadout.beamColor].hex,
        passcode: cleanPin,
      });
      createRoomSession(created.mode, loadout.playerName, created.code);
      setMode(created.mode);
      setIsCloudRoom(true);
      setRoomCode(created.code);
      setRoomPasscode(created.passcode);
      setActiveModal('none');
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to create cloud room.';
      setModalError(
        raw.includes('permission-denied') || raw.includes('PERMISSION_DENIED')
          ? 'Could not create room (account verification or permissions issue). Sign out and sign in again with Google.'
          : raw.startsWith('{')
            ? 'Could not create online room. Please check your connection and try again.'
            : raw
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateLocalMatch = () => {
    setModalError(null);
    const code = generateRoomCode();
    const targetMode: GameMode = mode === 'teams' ? 'teams' : 'ffa';
    const session = createRoomSession(targetMode, loadout.playerName, code);
    setSelfPlayerId(session.playerId);
    setLocalHostId(session.playerId);
    setMode(targetMode);
    setIsCloudRoom(false);
    setRoomCode(code);
    setActiveModal('none');
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeRoomCode(joinInput);
    if (!isValidRoomCode(code)) {
      setModalError('Enter a 4-character room code (e.g. KTQ8).');
      return;
    }
    setModalError(null);
    setBusyAction(true);
    try {
      const activeUser = user || auth.currentUser;
      if (activeUser) {
        const joined = await joinCloudRoom({
          user: activeUser,
          rawCode: code,
          name: loadout.playerName,
          avatarId: loadout.avatarId,
          weapon: loadout.primaryWeapon,
          beamHex: BEAM_COLORS[loadout.beamColor].hex,
          passcode: sanitizePasscode(joinPassInput),
        });
        createRoomSession(joined.mode, loadout.playerName, joined.code);
        setMode(joined.mode);
        setIsCloudRoom(true);
        setRoomCode(joined.code);
        setActiveModal('none');
        if (joined.status === 'countdown' || joined.status === 'playing') {
          launchedRef.current = true;
          router.push(
            `/play?room=${joined.code}&mode=${joined.mode}&thermal=${loadout.thermalProfile}&cloud=1`
          );
        }
      } else {
        const targetMode: GameMode = mode === 'teams' ? 'teams' : 'ffa';
        const session = createRoomSession(targetMode, loadout.playerName, code);
        setSelfPlayerId(session.playerId);
        setLocalHostId('');
        setMode(targetMode);
        setIsCloudRoom(false);
        setRoomCode(code);
        setActiveModal('none');
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not join room.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleStart = async () => {
    if (mode === 'solo' && !roomCode) {
      const code = generateRoomCode();
      createRoomSession('solo', loadout.playerName, code);
      router.push(`/play?room=${code}&mode=solo&thermal=${loadout.thermalProfile}`);
      return;
    }

    if (roomCode) {
      if (isCloudRoom && cloudRoom) {
        if (user?.uid !== cloudRoom.hostUid) return;
        setBusyAction(true);
        try {
          await startCloudCountdown(roomCode, 10);
          launchedRef.current = true;
          router.push(
            `/play?room=${roomCode}&mode=${mode}&thermal=${loadout.thermalProfile}&cloud=1`
          );
        } finally {
          setBusyAction(false);
        }
        return;
      }
      launchedRef.current = true;
      roomNetcode.broadcastMatchStart(10);
      router.push(`/play?room=${roomCode}&mode=${mode}&thermal=${loadout.thermalProfile}&prep=10`);
      return;
    }

    // No room yet and mode is FFA/Teams -> open the squad lobby directly
    router.push(`/squad?mode=${mode}`);
  };

  const handleCopyCode = async () => {
    if (!roomCode) {
      openSlotModal();
      return;
    }
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      openSlotModal();
    }
  };

  const occupants = useMemo<SquadOccupant[]>(() => {
    if (isCloudRoom && cloudPlayers.length > 0) {
      return cloudPlayers.map((p) => ({
        id: p.uid,
        name: p.name,
        avatarId: p.avatarId,
        photoUrl: p.photoUrl || undefined,
        slotIndex: p.slotIndex,
        team: p.team,
        weapon: p.weapon,
        beamHex: p.beamHex,
        score: p.score,
        hp: p.hp,
        isHost: p.isHost,
      }));
    }
    if (!isCloudRoom && roomCode && localPeers.length > 0) {
      return localPeers.map((p, idx) => ({
        id: p.id,
        name: p.name,
        avatarId: p.avatarId || (idx === 0 ? loadout.avatarId : 'amber'),
        photoUrl: p.photoUrl,
        slotIndex: p.slotIndex ?? idx,
        team: p.team,
        weapon: p.weapon,
        beamHex: p.beamHex,
        score: p.score,
        hp: p.hp,
        isHost: p.isHost ?? idx === 0,
      }));
    }
    return [];
  }, [isCloudRoom, cloudPlayers, roomCode, localPeers, loadout.avatarId]);

  const effective = computeEffectiveWeapon(loadout.primaryWeapon, loadout.attachments);
  const activeThermal = THERMAL_PROFILES[loadout.thermalProfile];
  const activeModeMeta = MODE_OPTIONS.find((m) => m.id === mode) || MODE_OPTIONS[0];
  const avatarPreset = AVATAR_PRESETS[loadout.avatarId] || AVATAR_PRESETS.cyan;
  const amHost =
    !roomCode ||
    (isCloudRoom ? user?.uid === cloudRoom?.hostUid : !localHostId || localHostId === selfPlayerId);
  const squadTotal = mode === 'teams' ? 6 : 4;
  const joinedCount = occupants.length;

  return (
    <div className="fixed inset-0 w-full h-full overflow-hidden select-none bg-[#2c3842] text-white">
      {/* Photorealistic Grounded 3D Tactical Operator Stage */}
      <LobbyBackdropStage />

      {/* TOP-CENTER: Minimal Icon Rail (Home · Gunsmith · Heat Mode) */}
      <nav
        aria-label="Primary lobby tools"
        className="fixed top-2.5 sm:top-3 left-1/2 -translate-x-1/2 z-20 hidden sm:flex items-center gap-6"
      >
        <span
          aria-current="page"
          className="relative p-1.5 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)]"
        >
          <Home className="w-5 h-5" />
          <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-5 h-[2px] bg-white rounded-full" />
        </span>
        <Link
          href="/gunsmith"
          aria-label="Open Gunsmith Lab"
          title="Gunsmith Lab"
          className="p-1.5 text-white/75 hover:text-white transition-colors drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)]"
        >
          <Wrench className="w-5 h-5" />
        </Link>
        <button
          type="button"
          onClick={() => setActiveModal('safety')}
          aria-label="Thermal and safety settings"
          title="Thermal & Safety Mode"
          className="p-1.5 text-white/75 hover:text-white transition-colors drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)] cursor-pointer"
        >
          <ShieldCheck className="w-5 h-5" />
        </button>
      </nav>

      {/* TOP-LEFT: Profile Badge + 4 Squad + Slots + Compact Quick Icons */}
      <section
        className="fixed top-2.5 sm:top-3.5 safe-pt z-20 flex flex-col gap-1.5"
        style={{ left: 'max(0.625rem, env(safe-area-inset-left))' }}
      >
        {/* Profile Plate */}
        <button
          type="button"
          onClick={() => setActiveModal('profile')}
          data-testid="lobby-profile-btn"
          className="flex items-center gap-2 pr-3 pl-0.5 py-0.5 bg-[#1b222a]/72 hover:bg-[#1b222a]/90 border border-white/20 rounded-sm cursor-pointer transition-colors w-fit min-w-[144px] sm:min-w-[172px]"
        >
          <div
            className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-[2px] overflow-hidden flex items-center justify-center border border-white/40 shrink-0"
            style={{ backgroundColor: avatarPreset.hex }}
          >
            {user?.photoURL ? (
              <Image
                src={user.photoURL}
                alt={loadout.playerName}
                fill
                sizes="36px"
                referrerPolicy="no-referrer"
                className="object-cover"
              />
            ) : (
              <span className="font-display text-sm font-bold text-slate-950">
                {getPlayerInitials(loadout.playerName)}
              </span>
            )}
          </div>
          <span className="font-display text-xs sm:text-sm font-bold tracking-wide text-white truncate max-w-[110px] sm:max-w-[128px]">
            {loadout.playerName}
          </span>
        </button>

        {/* Squad Slots Plate (0/4 + 4 crisp square + buttons) */}
        <div className="bg-[#1b222a]/68 border border-white/18 p-1.5 rounded-sm w-fit">
          <div className="flex items-center gap-1.5 mb-1 text-[10px] font-mono font-bold text-white/90">
            <Users className="w-3 h-3 text-white/85" />
            <span>
              {joinedCount}/{squadTotal}
            </span>
            {roomCode && (
              <span className="ml-1 text-amber-300 tracking-wider">{roomCode}</span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {[0, 1, 2, 3].map((idx) => {
              const occ = occupants[idx];
              if (occ) {
                const occPreset = AVATAR_PRESETS[occ.avatarId] || AVATAR_PRESETS.cyan;
                return (
                  <Link
                    key={idx}
                    href="/squad?mode=ffa"
                    title={`${occ.name} (${WEAPON_CATALOG[occ.weapon as WeaponId]?.shortName || 'Gun'})`}
                    className="relative w-7 h-7 sm:w-8 sm:h-8 rounded-[2px] border border-white/60 overflow-hidden flex items-center justify-center"
                    style={{ backgroundColor: occPreset.hex }}
                  >
                    {occ.photoUrl ? (
                      <Image
                        src={occ.photoUrl}
                        alt={occ.name}
                        fill
                        sizes="32px"
                        referrerPolicy="no-referrer"
                        className="object-cover"
                      />
                    ) : (
                      <span className="font-display text-[10px] font-bold text-slate-950">
                        {getPlayerInitials(occ.name)}
                      </span>
                    )}
                  </Link>
                );
              }
              return (
                <button
                  key={idx}
                  type="button"
                  data-testid={`lobby-plus-slot-${idx + 1}`}
                  aria-label={`Add friend to slot ${idx + 1}`}
                  onClick={openSlotModal}
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-[2px] bg-white/10 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white/90 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              );
            })}
          </div>
        </div>

        {/* 3 Small Utility Square Icon Buttons (matching reference row under + slots) */}
        <div className="flex items-center gap-1.5">
          <Link
            href="/squad?mode=ffa"
            aria-label="Open Free-For-All Squad Lobby"
            title="Squad Lobby"
            className="w-8 h-8 rounded-[2px] bg-[#1b222a]/72 hover:bg-[#1b222a]/92 border border-white/20 flex items-center justify-center text-white transition-colors"
          >
            <Users className="w-4 h-4" />
          </Link>
          <button
            type="button"
            onClick={handleCopyCode}
            aria-label={roomCode ? `Copy room code ${roomCode}` : 'Create or join room code'}
            title={roomCode ? `Copy Code ${roomCode}` : 'Room Code'}
            className="w-8 h-8 rounded-[2px] bg-[#1b222a]/72 hover:bg-[#1b222a]/92 border border-white/20 flex items-center justify-center text-white cursor-pointer transition-colors"
          >
            {copiedCode ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            data-testid="lobby-google-btn"
            onClick={() => (user ? setActiveModal('profile') : void signInWithGoogle())}
            disabled={authBusy}
            aria-label={user ? 'Open Google account profile' : 'Sign in with Google for 2-phone sync'}
            title={
              user
                ? `Signed in: ${profile?.displayName || user.displayName || user.email || 'Google'}`
                : 'Sign in with Google'
            }
            className={`w-8 h-8 rounded-[2px] border flex items-center justify-center cursor-pointer transition-colors ${
              user
                ? 'bg-emerald-600/80 border-emerald-300/60 text-white'
                : 'bg-[#1b222a]/72 hover:bg-[#1b222a]/92 border-white/20 text-white'
            }`}
          >
            {user ? <Cloud className="w-4 h-4" /> : <LogIn className="w-3.5 h-3.5" />}
          </button>
        </div>
      </section>

      {/* TOP-RIGHT: Room Badge + Fullscreen Button */}
      <div
        className="fixed top-2.5 sm:top-3.5 safe-pt z-20 flex items-center gap-1.5"
        style={{ right: 'max(0.625rem, env(safe-area-inset-right))' }}
      >
        <button
          type="button"
          onClick={openSlotModal}
          className="h-8 sm:h-9 px-2.5 rounded-[2px] bg-[#1b222a]/78 hover:bg-[#1b222a]/95 border border-white/22 font-mono text-[11px] font-bold tracking-wider uppercase flex items-center gap-1.5 cursor-pointer"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              roomCode ? (isCloudRoom ? 'bg-emerald-400' : 'bg-amber-300') : 'bg-slate-400'
            }`}
          />
          <span>{roomCode || 'ROOM'}</span>
        </button>
        <FullscreenButton
          compact
          className="!rounded-[2px] !min-h-[32px] !min-w-[32px] sm:!min-h-[36px] sm:!min-w-[36px] !bg-[#1b222a]/78 hover:!bg-[#1b222a]/95 !border-white/22 !text-white"
        />
      </div>

      {/* RIGHT SIDE: Minimal Tactical Card Stack (Loadout + Squad FFA — NO clutter) */}
      <aside
        className="fixed top-14 sm:top-16 z-20 flex flex-col gap-1.5 w-[142px] sm:w-[172px]"
        style={{ right: 'max(0.625rem, env(safe-area-inset-right))' }}
      >
        {/* Small 3-icon toolbar bar (matching reference RP/Chest/Shop header strip) */}
        <div className="grid grid-cols-3 bg-[#1e2630]/85 border border-white/20 rounded-[2px] divide-x divide-white/15">
          <button
            type="button"
            onClick={() => setActiveModal('guns')}
            aria-label="Open gun selector"
            className="h-10 sm:h-11 flex flex-col items-center justify-center hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Crosshair className="w-4 h-4 text-white" />
            <span className="font-mono text-[8px] font-bold uppercase tracking-wider text-white/85 mt-0.5">
              Guns
            </span>
          </button>
          <Link
            href="/gunsmith"
            aria-label="Open Gunsmith Lab"
            className="h-10 sm:h-11 flex flex-col items-center justify-center hover:bg-white/10 transition-colors"
          >
            <Wrench className="w-4 h-4 text-white" />
            <span className="font-mono text-[8px] font-bold uppercase tracking-wider text-white/85 mt-0.5">
              Mods
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setActiveModal('safety')}
            aria-label="Open heat mode settings"
            className="h-10 sm:h-11 flex flex-col items-center justify-center hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Thermometer className="w-4 h-4 text-emerald-300" />
            <span className="font-mono text-[8px] font-bold uppercase tracking-wider text-white/85 mt-0.5">
              {activeThermal.id.toUpperCase()}
            </span>
          </button>
        </div>

        {/* Equipped Gun Quick Banner (tap to pick any of the 5 3D guns) */}
        <button
          type="button"
          data-testid="lobby-weapon-banner"
          onClick={() => setActiveModal('guns')}
          className="relative overflow-hidden text-left p-2.5 sm:p-3 rounded-[2px] border border-cyan-300/35 bg-gradient-to-br from-[#122638]/92 via-[#19354d]/90 to-[#0e1b27]/95 hover:brightness-110 transition cursor-pointer"
        >
          <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-cyan-300">
            Loadout
          </div>
          <div
            data-testid="lobby-weapon-title"
            className="font-display text-sm sm:text-base font-extrabold uppercase tracking-wide text-white leading-tight mt-0.5 truncate"
          >
            {effective.shortName}
          </div>
          <div className="flex items-center justify-between mt-1">
            <span
              data-testid="lobby-weapon-dmg"
              className="font-mono text-[11px] font-bold text-[#F2B705]"
            >
              {effective.damage} DMG
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-white/75" />
          </div>
        </button>

        {/* Squad FFA Banner */}
        <Link
          href="/squad?mode=ffa"
          data-testid="lobby-squad-banner"
          className="relative overflow-hidden text-left p-2.5 sm:p-3 rounded-[2px] border border-emerald-300/35 bg-gradient-to-br from-[#10383a]/92 via-[#164b4b]/88 to-[#0e2629]/95 hover:brightness-110 transition"
        >
          <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-emerald-300">
            Free-For-All
          </div>
          <div className="font-display text-sm sm:text-base font-extrabold uppercase tracking-wide text-white leading-tight mt-0.5">
            Squad Lobby
          </div>
          <div className="flex items-center justify-between mt-1">
            <span className="font-mono text-[10px] font-bold text-white/90">
              {joinedCount > 0 ? `${joinedCount}/${squadTotal} Joined` : 'Create / Join'}
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-white/75" />
          </div>
        </Link>
      </aside>

      {/* BOTTOM-LEFT: Signature Mode Card + Bright Gold START Button + Micro Status */}
      <section
        className="fixed bottom-[54px] sm:bottom-3.5 safe-pb z-20 flex flex-col gap-1.5 w-[184px] sm:w-[220px]"
        style={{ left: 'max(0.625rem, env(safe-area-inset-left))' }}
      >
        {/* Mode Selector Plate */}
        <button
          type="button"
          data-testid="lobby-mode-selector"
          onClick={() => setActiveModal('mode')}
          className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-[2px] bg-[#1b222a]/86 hover:bg-[#1b222a]/96 border border-white/22 text-left cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="w-4 h-4 text-white/90 shrink-0" />
            <div className="min-w-0">
              <div className="font-display text-xs sm:text-sm font-bold leading-tight text-white truncate">
                {activeModeMeta.label}
              </div>
              <div className="font-mono text-[9px] text-white/70 truncate">
                {roomCode ? `Room: ${roomCode}` : activeModeMeta.sub.replace('Selected: ', '')}
              </div>
            </div>
          </div>
          <SlidersHorizontal className="w-3.5 h-3.5 text-white/70 shrink-0" />
        </button>

        {/* Bright Gold START Button (Exact Reference Placement & Vibe) */}
        <button
          type="button"
          data-start="true"
          data-testid="lobby-start-btn"
          disabled={busyAction || !amHost}
          onClick={handleStart}
          className="w-full h-[52px] sm:h-[62px] rounded-[2px] bg-[#F2B705] hover:bg-[#FFC928] active:scale-[0.99] disabled:opacity-70 text-[#11151C] font-display text-2xl sm:text-3xl font-extrabold tracking-[0.12em] uppercase shadow-[0_6px_20px_rgba(0,0,0,0.4)] cursor-pointer transition-all"
        >
          {!amHost ? 'WAIT HOST' : busyAction ? '...' : 'START'}
        </button>

        {/* Tiny Bottom Status Strip */}
        <div className="flex items-center gap-2 text-[9px] sm:text-[10px] font-mono text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            {activeThermal.shortLabel}
          </span>
          <span className="opacity-50">|</span>
          <span>{roomCode ? (isCloudRoom ? 'CLOUD' : 'LOCAL') : 'AR'}</span>
        </div>
      </section>

      {/* BOTTOM-RIGHT: Slim Horizontal Nav Strip (GUNS · GUNSMITH · SQUAD · HEAT) */}
      <nav
        aria-label="Lobby bottom menu"
        className="fixed bottom-2.5 left-2.5 right-2.5 sm:left-auto sm:bottom-3.5 sm:right-4 safe-pb z-20 grid grid-cols-4 sm:flex items-center bg-[#182028]/86 border border-white/18 rounded-[2px] divide-x divide-white/15"
      >
        <button
          type="button"
          onClick={() => setActiveModal('guns')}
          className="px-2 sm:px-4 h-9 sm:h-10 font-display text-[10px] sm:text-xs font-bold uppercase tracking-wider text-white/90 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
        >
          Guns
        </button>
        <Link
          href="/gunsmith"
          className="px-2 sm:px-4 h-9 sm:h-10 flex items-center justify-center font-display text-[10px] sm:text-xs font-bold uppercase tracking-wider text-white/90 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap"
        >
          Gunsmith
        </Link>
        <Link
          href="/squad?mode=ffa"
          className="px-2 sm:px-4 h-9 sm:h-10 flex items-center justify-center font-display text-[10px] sm:text-xs font-bold uppercase tracking-wider text-white/90 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap"
        >
          Squad
        </Link>
        <button
          type="button"
          onClick={() => setActiveModal('safety')}
          className="px-2 sm:px-4 h-9 sm:h-10 font-display text-[10px] sm:text-xs font-bold uppercase tracking-wider text-white/90 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
        >
          Heat
        </button>
      </nav>

      {/* MODE SELECTOR MODAL */}
      {activeModal === 'mode' && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
        >
          <div className="relative w-full max-w-sm rounded-xl bg-[#101720] border border-white/20 p-5 space-y-3 shadow-2xl">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              aria-label="Close mode selector"
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white">
              Select Mode
            </h2>
            <div className="space-y-2">
              {MODE_OPTIONS.map((opt) => {
                const active = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`mode-btn-${opt.id}`}
                    onClick={() => {
                      setMode(opt.id);
                      setActiveModal('none');
                      if (opt.id === 'ffa' || opt.id === 'teams') {
                        router.push(`/squad?mode=${opt.id}`);
                      }
                    }}
                    className={`w-full rounded-lg border p-3.5 text-left flex items-center justify-between cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#F2B705]/18 border-[#F2B705] text-white'
                        : 'bg-white/[0.04] border-white/12 text-slate-200 hover:border-white/30'
                    }`}
                  >
                    <div>
                      <div className="font-display text-base font-bold">{opt.label}</div>
                      <div className="font-mono text-[10px] text-slate-300 mt-0.5">
                        {opt.sub}
                      </div>
                    </div>
                    <span className="font-mono text-[10px] font-bold text-[#F2B705]">
                      {opt.cap === 1 ? '1P' : `UP TO ${opt.cap}P`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* INTERACTIVE 5-GUN 3D PICKER MODAL (compact horizontal Android-game layout, zero scroll) */}
      {activeModal === 'guns' && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/78"
        >
          <div className="relative w-full max-w-[680px] max-h-[calc(100dvh-20px)] rounded-lg bg-[#0e151f] border border-white/20 p-3 sm:p-4 shadow-2xl overflow-hidden flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              aria-label="Close gun picker"
              className="absolute top-2.5 right-2.5 w-7 h-7 rounded-sm bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer z-10"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Left / Top: Compact Live 3D Blaster Stage */}
            <div className="relative sm:flex-1 h-[150px] sm:h-[225px] rounded-md bg-[radial-gradient(circle_at_center,#172436_0%,#080c12_80%)] border border-white/10 overflow-hidden shrink-0">
              <GunPreviewCanvas
                weaponId={loadout.primaryWeapon}
                beamColor={loadout.beamColor}
                attachments={loadout.attachments}
                compact
              />
              <div className="absolute top-2 left-2.5 pointer-events-none">
                <h2 className="font-display text-lg sm:text-xl font-extrabold uppercase text-white leading-none">
                  {effective.name}
                </h2>
              </div>
            </div>

            {/* Right / Bottom: Compact Stats + 5-Gun Grid + Equip/Mods */}
            <div className="sm:w-[252px] flex flex-col justify-between gap-2.5 shrink-0">
              <div className="grid grid-cols-3 gap-1.5 sm:pr-7">
                <div className="rounded-sm bg-white/[0.05] border border-white/10 py-1.5 px-2 text-center">
                  <div className="font-mono text-[9px] text-slate-400">DMG</div>
                  <div className="font-display text-sm font-extrabold text-[#F2B705] tabular-nums">
                    {effective.damage}
                  </div>
                </div>
                <div className="rounded-sm bg-white/[0.05] border border-white/10 py-1.5 px-2 text-center">
                  <div className="font-mono text-[9px] text-slate-400">RATE</div>
                  <div className="font-display text-sm font-extrabold text-white tabular-nums">
                    {effective.fireRate.toFixed(1)}
                  </div>
                </div>
                <div className="rounded-sm bg-white/[0.05] border border-white/10 py-1.5 px-2 text-center">
                  <div className="font-mono text-[9px] text-slate-400">MAG</div>
                  <div className="font-display text-sm font-extrabold text-white tabular-nums">
                    {effective.magSize}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-5 sm:grid-cols-2 gap-1.5">
                {WEAPON_ORDER.map((id) => {
                  const w = WEAPON_CATALOG[id];
                  const active = loadout.primaryWeapon === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectWeapon(id)}
                      className={`rounded-sm py-1.5 px-1 sm:px-2.5 border text-center sm:flex sm:items-center sm:justify-between cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#F2B705]/20 border-[#F2B705] text-white'
                          : 'bg-white/[0.04] border-white/12 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      <span className="block font-display text-[10px] sm:text-xs font-bold truncate">
                        {w.shortName}
                      </span>
                      <span className="block font-mono text-[9px] sm:text-[10px] font-bold text-[#F2B705] tabular-nums">
                        {w.damage}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveModal('none')}
                  className="h-9 rounded-sm bg-[#F2B705] hover:bg-[#FFC928] text-slate-950 font-display font-extrabold uppercase tracking-wider text-xs cursor-pointer"
                >
                  Equip
                </button>
                <Link
                  href="/gunsmith"
                  className="h-9 rounded-sm bg-white/10 hover:bg-white/18 border border-white/20 text-xs font-display font-bold uppercase tracking-wider text-white flex items-center justify-center gap-1"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  Mods
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PROFILE EDITOR MODAL */}
      {activeModal === 'profile' && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/72"
        >
          <div className="relative w-full max-w-sm rounded-xl bg-[#101720] border border-white/20 p-5 space-y-4 shadow-2xl">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              aria-label="Close profile editor"
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white">
              Player Profile
            </h2>
            <AccountCard />
            <div className="space-y-2">
              <label htmlFor="profile-name-input" className="block font-mono text-[10px] uppercase text-slate-400">
                Display Name
              </label>
              <input
                id="profile-name-input"
                type="text"
                value={loadout.playerName}
                onChange={(e) => handleNameChange(e.target.value)}
                maxLength={16}
                className="w-full min-h-[42px] rounded-lg bg-[#080c12] border border-white/20 px-3 text-sm text-white focus:outline-none focus:border-[#F2B705]"
              />
            </div>
            <div className="space-y-2">
              <span className="block font-mono text-[10px] uppercase text-slate-400">
                Avatar Color
              </span>
              <div className="flex items-center gap-2.5 flex-wrap">
                {AVATAR_ORDER.map((av) => {
                  const preset = AVATAR_PRESETS[av];
                  const active = loadout.avatarId === av;
                  return (
                    <button
                      key={av}
                      type="button"
                      onClick={() => handleSelectAvatar(av)}
                      aria-label={`Select ${preset.label} color`}
                      className={`w-8 h-8 rounded-sm border-2 cursor-pointer transition-transform ${
                        active ? 'scale-110 border-white' : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                syncProfileToRoom(loadout);
                void updateCloudProfile({ displayName: loadout.playerName, avatarId: loadout.avatarId });
                setActiveModal('none');
              }}
              className="w-full min-h-[42px] rounded-lg bg-[#F2B705] hover:bg-[#FFC928] text-slate-950 font-display font-bold uppercase tracking-wider text-sm cursor-pointer"
            >
              Save Profile
            </button>
          </div>
        </div>
      )}

      {/* + SLOT CREATE / JOIN MATCH MODAL (compact game dialog, hides Google login once signed in) */}
      {activeModal === 'slot' && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 bg-black/78"
        >
          <div className="relative w-full max-w-[360px] rounded-lg bg-[#0e1520] border border-white/20 p-3.5 space-y-2.5 shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/12">
              <h2 className="font-display text-lg font-extrabold uppercase tracking-wider text-white">
                {slotStep === 'choose' ? 'Room' : 'Join Code'}
              </h2>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="Close squad modal"
                className="w-7 h-7 rounded-sm bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {slotStep === 'choose' ? (
              <div className="space-y-2">
                {user ? (
                  <div className="rounded-sm bg-emerald-500/12 border border-emerald-400/35 px-2.5 py-1.5 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
                    <span className="truncate font-medium">
                      {profile?.displayName || user.displayName || user.email}
                    </span>
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  </div>
                ) : (
                  <div
                    data-testid="slot-modal-google-box"
                    className="rounded-md bg-[#080c12] border border-white/15 p-2 space-y-1.5"
                  >
                    <button
                      type="button"
                      data-testid="lobby-modal-google-signin"
                      disabled={authBusy}
                      onClick={() => void signInWithGoogle()}
                      className="w-full h-10 rounded-sm bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      {authBusy ? 'Opening...' : 'Sign in with Google'}
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={() => void signInWithGoogleRedirect()}
                        className="flex-1 h-7 rounded-sm bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-[10px] font-medium text-cyan-100 inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Full-Page Login
                      </button>
                      {authBusy && (
                        <button
                          type="button"
                          onClick={resetAuthBusy}
                          className="h-7 px-2.5 rounded-sm bg-white/10 hover:bg-white/18 text-[10px] text-slate-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                    {isEmbeddedPreview && (
                      <p className="text-[10px] text-amber-200 leading-tight text-center">
                        In-app preview blocks popups — use Full-Page Login.
                      </p>
                    )}
                  </div>
                )}

                {roomPasscode && roomCode && (
                  <div className="rounded-sm bg-amber-500/15 border border-amber-400/35 px-2.5 py-1 text-[11px] text-amber-200 flex items-center gap-1.5">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>
                      {roomCode} PIN: <strong className="font-mono">{roomPasscode}</strong>
                    </span>
                  </div>
                )}

                <input
                  id="lobby-create-pin-input"
                  type="text"
                  inputMode="numeric"
                  aria-label="Optional 4-digit room PIN"
                  value={createPassInput}
                  onChange={(e) => setCreatePassInput(sanitizePasscode(e.target.value))}
                  maxLength={4}
                  placeholder="PIN (Optional)"
                  className="w-full h-9 rounded-sm bg-[#080c12] border border-white/18 px-3 text-center font-mono text-sm font-bold tracking-[0.28em] text-white placeholder:tracking-normal placeholder:font-normal placeholder:text-[11px] focus:outline-none focus:border-[#F2B705]"
                />

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={busyAction || authBusy}
                    onClick={handleCreateCloudMatch}
                    className="h-10 rounded-sm bg-[#F2B705] hover:bg-[#FFC928] disabled:opacity-60 text-slate-950 font-display font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    {user ? 'Create' : 'Sign In & Create'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setSlotStep('join');
                    }}
                    className="h-10 rounded-sm bg-white/10 hover:bg-white/18 border border-white/25 text-white font-display font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-cyan-300" />
                    Join
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <Link
                    href="/squad?mode=ffa"
                    className="flex-1 h-8 rounded-sm bg-white/5 hover:bg-white/10 border border-white/12 text-[11px] font-display font-bold uppercase tracking-wide text-slate-200 flex items-center justify-center gap-1"
                  >
                    <Users className="w-3 h-3 text-cyan-300" />
                    Squad
                  </Link>
                  {!user && (
                    <button
                      type="button"
                      onClick={handleCreateLocalMatch}
                      className="flex-1 h-8 rounded-sm bg-white/5 hover:bg-white/10 border border-white/12 text-[10px] font-mono text-slate-300 cursor-pointer"
                    >
                      Local Test
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleJoinSubmit} className="space-y-2">
                <input
                  type="text"
                  autoFocus
                  value={joinInput}
                  onChange={(e) => setJoinInput(normalizeRoomCode(e.target.value))}
                  maxLength={4}
                  placeholder="KTQ8"
                  className="w-full h-11 rounded-sm bg-[#080c12] border border-[#F2B705]/60 px-3 text-center font-mono text-2xl font-bold tracking-[0.35em] uppercase text-white focus:outline-none focus:border-[#F2B705]"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  value={joinPassInput}
                  onChange={(e) => setJoinPassInput(sanitizePasscode(e.target.value))}
                  maxLength={4}
                  placeholder="PIN (Optional)"
                  className="w-full h-9 rounded-sm bg-[#080c12] border border-white/18 px-3 text-center font-mono text-sm font-bold tracking-[0.28em] text-white placeholder:tracking-normal placeholder:font-normal placeholder:text-[11px] focus:outline-none focus:border-[#F2B705]"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSlotStep('choose')}
                    className="h-9 rounded-sm bg-white/10 hover:bg-white/18 text-xs font-display font-bold uppercase text-white cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="h-9 rounded-sm bg-[#F2B705] hover:bg-[#FFC928] text-slate-950 font-display font-extrabold text-xs uppercase tracking-wider cursor-pointer"
                  >
                    {busyAction ? '...' : 'Join'}
                  </button>
                </div>
              </form>
            )}

            {(modalError || authError) && (
              <p className="rounded-sm bg-rose-500/15 border border-rose-400/35 px-2.5 py-1.5 text-[11px] text-rose-200 leading-tight">
                {modalError || authError}
              </p>
            )}
          </div>
        </div>
      )}

      {/* THERMAL & SAFETY SETTINGS MODAL */}
      <SafetyModal
        open={activeModal === 'safety'}
        onClose={() => setActiveModal('none')}
        thermalProfile={loadout.thermalProfile}
        onSelectThermal={handleThermalSelect}
      />
    </div>
  );
}
