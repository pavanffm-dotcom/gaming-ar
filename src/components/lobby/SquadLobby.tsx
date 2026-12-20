'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  Cloud,
  Copy,
  Crown,
  ExternalLink,
  Lock,
  LogIn,
  LogOut,
  Play,
  Plus,
  Shield,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import lobbyBg from '@/src/assets/images/lobby_arena_bg_1797750027447.jpg';
import { useFirebaseAuth } from '@/src/components/providers/FirebaseProvider';
import FullscreenButton from '@/src/components/ui/FullscreenButton';
import {
  createCloudRoom,
  joinCloudRoom,
  kickCloudPlayer,
  leaveCloudRoom,
  startCloudCountdown,
  subscribeCloudPlayers,
  subscribeCloudRoom,
  subscribeOpenCloudRooms,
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
  type GameMode,
} from '@/src/lib/engine/rules';
import {
  createRoomSession,
  loadRoomSession,
  roomNetcode,
  type PeerPlayer,
} from '@/src/lib/netcode';
import {
  AVATAR_ORDER,
  AVATAR_PRESETS,
  buildSquadSlots,
  getPlayerInitials,
  getSquadCapacity,
  sanitizeDisplayName,
  type AvatarId,
  type SquadOccupant,
} from '@/src/lib/squadSlots';
import {
  BEAM_COLORS,
  DEFAULT_LOADOUT,
  loadLoadout,
  saveLoadout,
  WEAPON_CATALOG,
  WEAPON_ORDER,
  type LoadoutConfig,
  type WeaponId,
} from '@/src/lib/weapons';

type SlotModalStep = 'choose' | 'join';

export default function SquadLobby() {
  const router = useRouter();
  const searchParams = useSearchParams();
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
    signOutUser,
    updateCloudProfile,
    clearAuthError,
  } = useFirebaseAuth();

  const initialMode: GameMode =
    searchParams.get('mode') === 'teams' ? 'teams' : 'ffa';

  const [mode, setMode] = useState<GameMode>(initialMode);
  const [loadout, setLoadout] = useState<LoadoutConfig>(DEFAULT_LOADOUT);
  const [hydrated, setHydrated] = useState(false);

  // Active room state (null until player creates or joins a room — P1 sits alone with 3 + slots)
  const [roomCode, setRoomCode] = useState<string>('');
  const [roomPasscode, setRoomPasscode] = useState<string>('');
  const [isCloudRoom, setIsCloudRoom] = useState(false);
  const [cloudRoom, setCloudRoom] = useState<CloudRoomDoc | null>(null);
  const [cloudPlayers, setCloudPlayers] = useState<CloudPlayerDoc[]>([]);
  const [openRooms, setOpenRooms] = useState<CloudRoomDoc[]>([]);
  const [localPeers, setLocalPeers] = useState<PeerPlayer[]>([]);
  const [localHostId, setLocalHostId] = useState<string>('');

  // Plus-slot modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalStep, setModalStep] = useState<SlotModalStep>('choose');
  const [clickedSlotIndex, setClickedSlotIndex] = useState<number>(1);
  const [joinInput, setJoinInput] = useState('');
  const [createPassInput, setCreatePassInput] = useState('');
  const [joinPassInput, setJoinPassInput] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'code' | 'pin' | 'link' | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const launchedRef = useRef(false);
  const [selfPlayerId, setSelfPlayerId] = useState<string>('');

  // Hydrate loadout & URL room code if friend followed an invite link
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = loadLoadout();
      setLoadout(saved);

      const paramMode = searchParams.get('mode');
      if (paramMode === 'teams' || paramMode === 'ffa') {
        setMode(paramMode);
      }

      const paramRoom = searchParams.get('room');
      const cleanedParam = paramRoom ? normalizeRoomCode(paramRoom) : '';
      if (isValidRoomCode(cleanedParam)) {
        setJoinInput(cleanedParam);
        setModalStep('join');
        setModalOpen(true);
      } else {
        const savedSession = loadRoomSession();
        if (savedSession && savedSession.roomCode !== 'SOLO' && isValidRoomCode(savedSession.roomCode)) {
          // Keep lobby clean until user opens or rejoins explicitly unless room param present
        }
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [searchParams]);

  // Subscribe to live public Open Rooms when signed in and not yet inside a room
  useEffect(() => {
    if (!authReady || !user || roomCode) {
      return;
    }
    const unsub = subscribeOpenCloudRooms(
      (list) => setOpenRooms(list),
      () => setOpenRooms([])
    );
    return () => {
      unsub();
      setOpenRooms([]);
    };
  }, [authReady, user, roomCode]);

  // If Google user signs in and player still has default name, prefill nicely from displayName
  useEffect(() => {
    if (!hydrated || !user?.displayName) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setLoadout((prev) => {
        if (prev.playerName !== 'Agent-01') return prev;
        const nextName = sanitizeDisplayName(user.displayName?.split(' ')[0] || 'Agent-01', 'Agent-01').slice(0, 16);
        const next = { ...prev, playerName: nextName };
        saveLoadout(next);
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [hydrated, user?.displayName]);

  // Subscribe to Firestore cloud room when active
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
        if (docData && (docData.status === 'countdown' || docData.status === 'playing') && !launchedRef.current) {
          launchedRef.current = true;
          createRoomSession(docData.mode, loadout.playerName, docData.code);
          router.push(`/play?room=${docData.code}&mode=${docData.mode}&thermal=${loadout.thermalProfile}&cloud=1`);
        }
      },
      (err) => {
        setActionError(err.message.includes('permission') ? 'Please sign in with Google to view this cloud room.' : 'Lost connection to room.');
      }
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

  // Subscribe to local BroadcastChannel room when using Same-Device Local Mode
  useEffect(() => {
    if (!hydrated || isCloudRoom || !roomCode || !isValidRoomCode(roomCode)) return;
    const session = createRoomSession(mode, loadout.playerName, roomCode);
    queueMicrotask(() => setSelfPlayerId(session.playerId));

    const unsubPeers = roomNetcode.subscribePeers(setLocalPeers);
    const unsubStart = roomNetcode.subscribeMatchStart((msg) => {
      if (launchedRef.current) return;
      launchedRef.current = true;
      router.push(`/play?room=${msg.room}&mode=${msg.mode}&thermal=${loadout.thermalProfile}&prep=${msg.countdown ?? 10}`);
    });

    roomNetcode.join({
      roomCode: session.roomCode,
      mode,
      player: {
        id: session.playerId,
        name: loadout.playerName,
        team: mode === 'teams' ? 'alpha' : 'ffa',
        score: 0,
        hp: 100,
        weapon: loadout.primaryWeapon,
        beamHex: BEAM_COLORS[loadout.beamColor].hex,
        avatarId: loadout.avatarId,
        slotIndex: localHostId === session.playerId ? 0 : undefined,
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
  }, [hydrated, isCloudRoom, roomCode, mode, localHostId]);

  // Sync loadout changes (name / gun / avatar) into active room without recreating channel
  const syncLoadoutTimerRef = useRef<number | null>(null);
  const pushProfileUpdate = (next: LoadoutConfig) => {
    if (!roomCode) return;
    if (isCloudRoom && user) {
      if (syncLoadoutTimerRef.current) window.clearTimeout(syncLoadoutTimerRef.current);
      syncLoadoutTimerRef.current = window.setTimeout(() => {
        updateCloudPlayer(roomCode, user.uid, {
          name: next.playerName,
          avatarId: next.avatarId,
          weapon: next.primaryWeapon,
          beamHex: BEAM_COLORS[next.beamColor].hex,
        }).catch(() => {});
      }, 350);
    } else {
      roomNetcode.updateSelf({
        name: next.playerName,
        avatarId: next.avatarId,
        weapon: next.primaryWeapon,
        beamHex: BEAM_COLORS[next.beamColor].hex,
      });
    }
  };

  useEffect(() => {
    return () => {
      if (syncLoadoutTimerRef.current) window.clearTimeout(syncLoadoutTimerRef.current);
    };
  }, []);

  const handleSelectWeapon = (id: WeaponId) => {
    const next = { ...loadout, primaryWeapon: id };
    setLoadout(next);
    saveLoadout(next);
    pushProfileUpdate(next);
    void updateCloudProfile({ primaryWeapon: id });
  };

  const handleSelectAvatar = (id: AvatarId) => {
    const next = { ...loadout, avatarId: id };
    setLoadout(next);
    saveLoadout(next);
    pushProfileUpdate(next);
    void updateCloudProfile({ avatarId: id });
  };

  const handleNameChange = (val: string) => {
    const next = { ...loadout, playerName: val.slice(0, 16) };
    setLoadout(next);
    saveLoadout(next);
    pushProfileUpdate(next);
  };

  const openPlusSlotModal = (slotIndex: number) => {
    setClickedSlotIndex(slotIndex);
    setModalStep('choose');
    setActionError(null);
    clearAuthError();
    setModalOpen(true);
  };

  const handleCreateCloudMatch = async () => {
    setActionError(null);
    const cleanedPass = sanitizePasscode(createPassInput);
    if (createPassInput.trim().length > 0 && cleanedPass.length !== 4) {
      setActionError('Room password must be 4 digits (or leave empty for open room).');
      return;
    }
    setBusyAction(true);
    try {
      let activeUser = user || auth.currentUser;
      if (!activeUser) {
        activeUser = await signInWithGoogle();
      }
      if (!activeUser) {
        return;
      }
      const created = await createCloudRoom({
        user: activeUser,
        mode,
        name: loadout.playerName,
        avatarId: loadout.avatarId,
        weapon: loadout.primaryWeapon,
        beamHex: BEAM_COLORS[loadout.beamColor].hex,
        passcode: cleanedPass,
      });
      createRoomSession(created.mode, loadout.playerName, created.code);
      setIsCloudRoom(true);
      setRoomCode(created.code);
      setRoomPasscode(created.passcode);
      setModalOpen(false);
      setStatusNotice(
        created.passcode
          ? `Room ${created.code} created! Share code + PIN ${created.passcode}.`
          : `Room ${created.code} created! Share this code with your friend.`
      );
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to create cloud room.';
      setActionError(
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
    setActionError(null);
    const code = generateRoomCode();
    const session = createRoomSession(mode, loadout.playerName, code);
    setSelfPlayerId(session.playerId);
    setIsCloudRoom(false);
    setCloudRoom(null);
    setCloudPlayers([]);
    setLocalHostId(session.playerId);
    setRoomCode(code);
    setModalOpen(false);
    setStatusNotice(`Local room ${code} created for same-browser pairing.`);
  };

  const handleJoinMatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeRoomCode(joinInput);
    if (!isValidRoomCode(code)) {
      setActionError('Enter a valid 4-character room code (e.g. KTQ8).');
      return;
    }
    setActionError(null);
    setBusyAction(true);
    try {
      if (user) {
        const joined = await joinCloudRoom({
          user,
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
        setModalOpen(false);
        setStatusNotice(`Joined room ${joined.code}!`);
        if (joined.status === 'countdown' || joined.status === 'playing') {
          launchedRef.current = true;
          router.push(`/play?room=${joined.code}&mode=${joined.mode}&thermal=${loadout.thermalProfile}&cloud=1`);
        }
      } else {
        // Fallback: Same-browser local room join (explicitly labelled)
        const session = createRoomSession(mode, loadout.playerName, code);
        setSelfPlayerId(session.playerId);
        setIsCloudRoom(false);
        setLocalHostId('');
        setRoomCode(code);
        setModalOpen(false);
        setStatusNotice(`Joined local room ${code} (same-browser mode).`);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleJoinWithGoogle = async () => {
    setActionError(null);
    setBusyAction(true);
    try {
      const activeUser = user || (await signInWithGoogle());
      if (!activeUser) return;
      const code = normalizeRoomCode(joinInput);
      if (!isValidRoomCode(code)) {
        setActionError('Enter a 4-character code first, then tap Join.');
        return;
      }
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
      setModalOpen(false);
      setStatusNotice(`Joined cloud room ${joined.code}!`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not join cloud room.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleQuickJoinOpenRoom = async (code: string) => {
    if (!user) return;
    setActionError(null);
    setBusyAction(true);
    try {
      const joined = await joinCloudRoom({
        user,
        rawCode: code,
        name: loadout.playerName,
        avatarId: loadout.avatarId,
        weapon: loadout.primaryWeapon,
        beamHex: BEAM_COLORS[loadout.beamColor].hex,
      });
      createRoomSession(joined.mode, loadout.playerName, joined.code);
      setMode(joined.mode);
      setIsCloudRoom(true);
      setRoomCode(joined.code);
      setStatusNotice(`Joined open room ${joined.code}!`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to join open room.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleReady = async () => {
    if (!isCloudRoom || !user || !roomCode) return;
    const me = cloudPlayers.find((p) => p.uid === user.uid);
    if (!me) return;
    try {
      await updateCloudPlayer(roomCode, user.uid, { ready: !me.ready });
    } catch {
      // Ignore transient failure
    }
  };

  const handleSwitchTeam = async (nextTeam: 'alpha' | 'bravo') => {
    if (!isCloudRoom || !user || !roomCode || mode !== 'teams') return;
    try {
      await updateCloudPlayer(roomCode, user.uid, { team: nextTeam });
    } catch {
      // Ignore transient failure
    }
  };

  const handleKickPlayer = async (targetUid: string) => {
    if (!isCloudRoom || !roomCode || !user || user.uid !== cloudRoom?.hostUid) return;
    setBusyAction(true);
    try {
      await kickCloudPlayer({ code: roomCode, targetUid });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not remove player.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (isCloudRoom && user && roomCode) {
      setBusyAction(true);
      try {
        await leaveCloudRoom({ user, code: roomCode });
      } catch {
        // Ignore cleanup failures
      } finally {
        setBusyAction(false);
      }
    }
    roomNetcode.leave();
    setRoomCode('');
    setIsCloudRoom(false);
    setCloudRoom(null);
    setCloudPlayers([]);
    setLocalPeers([]);
    setLocalHostId('');
    setStatusNotice(null);
  };

  const handleCopy = async (kind: 'code' | 'pin' | 'link') => {
    if (!roomCode) return;
    const text =
      kind === 'code'
        ? roomCode
        : kind === 'pin'
          ? roomPasscode
          : typeof window !== 'undefined'
            ? `${window.location.origin}/squad?mode=${mode}&room=${roomCode}`
            : roomCode;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      setStatusNotice(`Share code: ${roomCode}`);
    }
  };

  const handleStartMatch = async () => {
    if (!roomCode) {
      const code = generateRoomCode();
      createRoomSession(mode, loadout.playerName, code);
      router.push(`/play?room=${code}&mode=${mode}&thermal=${loadout.thermalProfile}`);
      return;
    }

    if (isCloudRoom && cloudRoom) {
      const amHost = user?.uid === cloudRoom.hostUid;
      if (amHost) {
        setBusyAction(true);
        try {
          await startCloudCountdown(roomCode, 10);
          launchedRef.current = true;
          router.push(`/play?room=${roomCode}&mode=${mode}&thermal=${loadout.thermalProfile}&cloud=1`);
        } catch (err) {
          setActionError(err instanceof Error ? err.message : 'Failed to start match.');
        } finally {
          setBusyAction(false);
        }
      }
      return;
    }

    // Local BroadcastChannel match start syncs all joined tabs immediately with 10s hide countdown
    launchedRef.current = true;
    roomNetcode.broadcastMatchStart(10);
    router.push(`/play?room=${roomCode}&mode=${mode}&thermal=${loadout.thermalProfile}&prep=10`);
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
        ready: p.ready,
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
        ready: p.ready ?? true,
        isHost: p.isHost ?? idx === 0,
      }));
    }

    // Default pre-room view: Player 1 seated with their profile + 3 open + slots
    return [
      {
        id: user?.uid || 'self-local',
        name: loadout.playerName || 'Agent-01',
        avatarId: loadout.avatarId,
        photoUrl: user?.photoURL || undefined,
        slotIndex: 0,
        team: mode === 'teams' ? 'alpha' : 'ffa',
        weapon: loadout.primaryWeapon,
        beamHex: BEAM_COLORS[loadout.beamColor].hex,
        score: 0,
        hp: 100,
        ready: true,
        isHost: true,
      },
    ];
  }, [isCloudRoom, cloudPlayers, roomCode, localPeers, loadout, mode, user]);

  const capacity = getSquadCapacity(mode);
  const slots = useMemo(() => buildSquadSlots(mode, occupants), [mode, occupants]);
  const amHost =
    !roomCode ||
    (isCloudRoom ? user?.uid === cloudRoom?.hostUid : !localHostId || localHostId === selfPlayerId);
  const invitePath = roomCode ? `/squad?mode=${mode}&room=${roomCode}` : `/squad?mode=${mode}`;

  return (
    <div className="relative min-h-[100dvh] bg-[#070b10] text-slate-100 flex flex-col">
      {/* Backdrop */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <Image
          src={lobbyBg}
          alt="Tactical AR arena backdrop"
          fill
          priority
          sizes="100vw"
          referrerPolicy="no-referrer"
          className="object-cover object-center opacity-42"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#070b10]/90 via-[#070b10]/76 to-[#070b10]/95" />
      </div>

      {/* Top Bar */}
      <header className="relative z-20 flex items-center justify-between gap-3 px-4 sm:px-8 h-16 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="min-h-[38px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-display font-bold tracking-wider uppercase text-slate-200 flex items-center gap-1.5 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Lobby
          </Link>
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-xl font-bold tracking-wide text-white whitespace-nowrap">
              <span className="sm:hidden">{mode === 'teams' ? '3v3 Squad' : 'FFA Squad'}</span>
              <span className="hidden sm:inline">
                {mode === 'teams' ? '3v3 Teams Squad' : 'Free-For-All Squad'}
              </span>
            </h1>
            <p className="font-mono text-[10px] text-slate-400 whitespace-nowrap">
              <span className="sm:hidden">{occupants.length}/{capacity} Players</span>
              <span className="hidden sm:inline">
                {occupants.length}/{capacity} Players · Tap any + slot to Create or Join
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            <button
              type="button"
              data-testid="squad-signed-in-pill"
              onClick={signOutUser}
              disabled={authBusy}
              title={`Signed in as ${user.displayName || user.email || 'Player'} — click to sign out`}
              className="flex min-h-[38px] px-2 sm:px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-xs font-medium text-emerald-200 items-center gap-1.5 sm:gap-2 cursor-pointer"
            >
              {user.photoURL ? (
                <span className="relative w-5 h-5 rounded-full overflow-hidden border border-emerald-300/60 shrink-0">
                  <Image
                    src={user.photoURL}
                    alt={profile?.displayName || user.displayName || 'Player'}
                    fill
                    sizes="20px"
                    referrerPolicy="no-referrer"
                    className="object-cover"
                  />
                </span>
              ) : (
                <Cloud className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              )}
              <span className="max-w-[72px] sm:max-w-[110px] truncate">
                {profile?.displayName || user.displayName || 'Synced'}
              </span>
              <span className="hidden sm:inline-flex items-center gap-0.5 text-[10px] font-mono text-amber-300">
                <Trophy className="w-3 h-3" />
                {profile?.wins ?? 0}
              </span>
              <LogOut className="w-3 h-3 opacity-75 shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="squad-google-signin"
              onClick={signInWithGoogle}
              disabled={authBusy}
              className="min-h-[38px] px-3 rounded-lg bg-white hover:bg-slate-100 text-xs font-display font-bold uppercase tracking-wide text-slate-950 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign in with Google</span>
              <span className="sm:hidden">Sign In</span>
            </button>
          )}
          <FullscreenButton compact />
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 flex flex-col justify-between gap-6">
        {/* Room Code Bar (shown immediately after Create or Join Match) */}
        {roomCode ? (
          <section
            data-testid="squad-room-banner"
            className="rounded-2xl bg-[#0c141f]/95 border border-cyan-400/45 p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_0_24px_rgba(6,182,212,0.12)]"
          >
            <div className="flex items-center gap-4">
              <div>
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                  <Cloud className="w-3 h-3" />
                  {isCloudRoom ? 'Cloud Room · 2-Phone Sync Active' : 'Local Room · Same Browser Only'}
                </div>
                <div
                  data-testid="squad-room-code"
                  className="flex items-center gap-2.5 font-mono text-3xl sm:text-4xl font-bold tracking-[0.26em] text-white tabular-nums mt-0.5"
                >
                  <span>{roomCode}</span>
                  {roomPasscode && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/45 text-xs tracking-widest text-amber-200">
                      <Lock className="w-3 h-3" />
                      {roomPasscode}
                    </span>
                  )}
                </div>
              </div>
              {statusNotice && (
                <p className="hidden md:block text-xs text-slate-300 max-w-[240px] leading-snug">
                  {statusNotice}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('code')}
                className="min-h-[38px] px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-xs font-semibold text-cyan-100 flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'code' ? 'Copied' : 'Copy Code'}
              </button>
              {roomPasscode && (
                <button
                  type="button"
                  onClick={() => handleCopy('pin')}
                  className="min-h-[38px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-xs font-semibold text-amber-100 flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'pin' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Lock className="w-3.5 h-3.5" />}
                  {copiedKey === 'pin' ? 'PIN Copied' : `Copy PIN`}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopy('link')}
                className="min-h-[38px] px-3 rounded-lg bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'link' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <UserPlus className="w-3.5 h-3.5" />}
                {copiedKey === 'link' ? 'Link Copied' : 'Share Link'}
              </button>
              {!isCloudRoom && (
                <Link
                  href={invitePath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3 rounded-lg bg-white/8 hover:bg-white/14 border border-white/15 text-xs font-medium text-slate-200 flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5 text-cyan-300" />
                  2nd Tab Test
                </Link>
              )}
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="min-h-[38px] px-3 rounded-lg border border-rose-500/40 hover:bg-rose-500/15 text-xs font-medium text-rose-300 cursor-pointer"
              >
                Leave
              </button>
            </div>
          </section>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
              <span className="font-mono text-[11px] uppercase tracking-wider text-cyan-300">
                Your squad is ready — tap any + card to Create Match or Join with a Code
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMode('ffa')}
                  className={`px-3 py-1 rounded-lg border font-display text-xs font-bold uppercase cursor-pointer ${
                    mode === 'ffa'
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                      : 'bg-white/5 text-slate-300 border-white/15 hover:text-white'
                  }`}
                >
                  Free-For-All (4)
                </button>
                <button
                  type="button"
                  onClick={() => setMode('teams')}
                  className={`px-3 py-1 rounded-lg border font-display text-xs font-bold uppercase cursor-pointer ${
                    mode === 'teams'
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                      : 'bg-white/5 text-slate-300 border-white/15 hover:text-white'
                  }`}
                >
                  3v3 Teams (6)
                </button>
              </div>
            </div>

            {user && openRooms.length > 0 && (
              <section
                data-testid="open-rooms-list"
                className="rounded-xl bg-[#0c141f]/88 border border-emerald-400/30 p-3 space-y-2"
              >
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  Live Open Rooms ({openRooms.length})
                </div>
                <div className="flex gap-2 overflow-x-auto pb-0.5">
                  {openRooms.map((r) => (
                    <div
                      key={r.code}
                      className="min-w-[180px] rounded-lg bg-black/40 border border-white/12 px-3 py-2 flex items-center justify-between gap-2 shrink-0"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold text-white tracking-wider">
                          {r.code}{' '}
                          <span className="text-[10px] text-cyan-300 uppercase">
                            {r.mode === 'teams' ? '3v3' : 'FFA'}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 truncate">
                          {r.hostName} · {r.playerCount}/{r.maxPlayers}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleQuickJoinOpenRoom(r.code)}
                        className="min-h-[30px] px-2.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-[11px] font-bold uppercase cursor-pointer"
                      >
                        Join
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* Squad Player Slots Grid (P1 Profile + 3 empty + slots in FFA, 6 in Teams) */}
        <section
          data-testid="squad-slots-grid"
          className={`grid gap-3.5 sm:gap-5 ${
            mode === 'teams'
              ? 'grid-cols-2 sm:grid-cols-3'
              : 'grid-cols-2 lg:grid-cols-4'
          }`}
        >
          {slots.map((slot) => {
            const p = slot.occupant;
            if (!p) {
              return (
                <button
                  key={slot.slotIndex}
                  type="button"
                  data-testid={`empty-slot-${slot.slotIndex + 1}`}
                  aria-label={`Add player to slot ${slot.slotIndex + 1}`}
                  onClick={() => openPlusSlotModal(slot.slotIndex)}
                  className="group min-h-[210px] sm:min-h-[250px] rounded-2xl border-2 border-dashed border-white/22 hover:border-cyan-400 bg-[#0c121b]/65 hover:bg-cyan-500/[0.08] flex flex-col items-center justify-center gap-3 p-4 transition-all cursor-pointer"
                >
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-white/25 group-hover:border-cyan-300 bg-white/[0.04] group-hover:bg-cyan-500/20 flex items-center justify-center transition-all group-hover:scale-105">
                    <Plus className="w-8 h-8 sm:w-10 sm:h-10 text-slate-300 group-hover:text-cyan-200" />
                  </div>
                  <div className="text-center">
                    <div className="font-display text-sm font-bold tracking-wider uppercase text-slate-200 group-hover:text-white">
                      Slot {slot.slotIndex + 1}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400 group-hover:text-cyan-200 mt-0.5">
                      {slot.teamLabel ? `${slot.teamLabel} · ` : ''}Create / Join
                    </div>
                  </div>
                </button>
              );
            }

            const preset = AVATAR_PRESETS[p.avatarId] || AVATAR_PRESETS.cyan;
            const wSpec = WEAPON_CATALOG[p.weapon as WeaponId] || WEAPON_CATALOG.rifle;
            const isSelf =
              (isCloudRoom && user && p.id === user.uid) ||
              (!isCloudRoom && (p.id === selfPlayerId || p.id === 'self-local'));

            return (
              <div
                key={slot.slotIndex}
                data-testid={`filled-slot-${slot.slotIndex + 1}`}
                className={`relative min-h-[210px] sm:min-h-[250px] rounded-2xl border p-4 flex flex-col items-center justify-between text-center bg-[#0d141f]/92 ${
                  isSelf
                    ? 'border-cyan-400/70 shadow-[0_0_24px_rgba(6,182,212,0.16)]'
                    : 'border-white/18'
                }`}
              >
                {/* Top badges */}
                <div className="w-full flex items-center justify-between gap-1 text-[10px] font-mono uppercase">
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-slate-200 font-bold">
                    P{slot.slotIndex + 1}
                    {slot.teamLabel ? ` · ${slot.teamLabel}` : ''}
                  </span>
                  <div className="flex items-center gap-1">
                    {p.isHost ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40 flex items-center gap-1 font-bold">
                        <Crown className="w-2.5 h-2.5" />
                        HOST
                      </span>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded-full border font-bold ${
                          p.ready === false
                            ? 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                        }`}
                      >
                        {p.ready === false ? 'WAIT' : 'READY'}
                      </span>
                    )}
                    {isCloudRoom && amHost && !isSelf && cloudRoom?.status === 'waiting' && (
                      <button
                        type="button"
                        onClick={() => void handleKickPlayer(p.id)}
                        disabled={busyAction}
                        aria-label={`Remove ${p.name}`}
                        title={`Remove ${p.name}`}
                        className="w-5 h-5 rounded-full bg-rose-500/20 hover:bg-rose-500/40 border border-rose-400/40 flex items-center justify-center text-rose-200 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Avatar Portrait / Crest */}
                <div className="my-2 flex flex-col items-center gap-2.5">
                  <div
                    className={`relative w-20 h-20 sm:w-24 sm:h-24 rounded-full border-[3px] overflow-hidden flex items-center justify-center shadow-lg ${preset.bgClass} ${preset.ringClass}`}
                  >
                    {p.photoUrl ? (
                      <Image
                        src={p.photoUrl}
                        alt={p.name}
                        fill
                        sizes="96px"
                        referrerPolicy="no-referrer"
                        className="object-cover"
                      />
                    ) : (
                      <span className={`font-display text-2xl sm:text-3xl font-bold tracking-wider ${preset.textClass}`}>
                        {getPlayerInitials(p.name)}
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="font-display text-lg font-bold text-white leading-tight max-w-[160px] truncate">
                      {p.name}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                      {isSelf ? 'You' : preset.label}
                    </div>
                  </div>
                </div>

                {/* Equipped Weapon Summary */}
                <div className="w-full rounded-xl bg-black/40 border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: p.beamHex }}
                    />
                    <span className="font-display text-xs font-bold text-slate-100 truncate">
                      {wSpec.shortName}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-bold text-amber-300 tabular-nums shrink-0">
                    {wSpec.damage} DMG
                  </span>
                </div>
              </div>
            );
          })}
        </section>

        {/* Bottom Control Strip: Profile Editor + 5-Gun Selector + START MATCH */}
        <section className="rounded-2xl bg-[#0b1119]/92 border border-white/12 p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center overflow-hidden">
          {/* Profile name & avatar color */}
          <div className="lg:col-span-4 space-y-2 min-w-0">
            <label htmlFor="squad-player-name" className="block text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Your Profile Name &amp; Avatar
            </label>
            <div className="flex flex-col gap-2 min-w-0">
              <input
                id="squad-player-name"
                type="text"
                value={loadout.playerName}
                onChange={(e) => handleNameChange(e.target.value)}
                maxLength={16}
                placeholder="Agent-01"
                className="w-full min-h-[40px] rounded-xl bg-[#070b10] border border-white/15 px-3 text-sm text-white focus:outline-none focus:border-cyan-400"
              />
              <div className="flex items-center gap-2 flex-wrap">
                {AVATAR_ORDER.map((av) => {
                  const preset = AVATAR_PRESETS[av];
                  const active = loadout.avatarId === av;
                  return (
                    <button
                      key={av}
                      type="button"
                      onClick={() => handleSelectAvatar(av)}
                      aria-label={`Select ${preset.label} avatar`}
                      className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                        active ? 'scale-110 border-white' : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* 5-Gun Quick Selector */}
          <div className="lg:col-span-5 space-y-2 min-w-0">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Pick Your Gun
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {WEAPON_ORDER.map((id) => {
                const w = WEAPON_CATALOG[id];
                const active = loadout.primaryWeapon === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectWeapon(id)}
                    className={`rounded-xl py-2 px-1 border text-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-400 text-white'
                        : 'bg-[#070b10] border-white/10 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <div className="font-display text-[11px] font-bold truncate">{w.shortName}</div>
                    <div className="font-mono text-[10px] text-amber-300 tabular-nums">{w.damage}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Start Match / Ready / Team Switch CTA */}
          <div className="lg:col-span-3 flex flex-col gap-1.5">
            {isCloudRoom && mode === 'teams' && user && roomCode && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleSwitchTeam('alpha')}
                  className={`min-h-[30px] rounded-lg border font-mono text-[10px] font-bold uppercase cursor-pointer ${
                    cloudPlayers.find((cp) => cp.uid === user.uid)?.team === 'alpha'
                      ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                      : 'bg-white/5 border-white/12 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  Alpha
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwitchTeam('bravo')}
                  className={`min-h-[30px] rounded-lg border font-mono text-[10px] font-bold uppercase cursor-pointer ${
                    cloudPlayers.find((cp) => cp.uid === user.uid)?.team === 'bravo'
                      ? 'bg-rose-500/25 border-rose-400 text-rose-100'
                      : 'bg-white/5 border-white/12 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  Bravo
                </button>
              </div>
            )}
            {amHost ? (
              <button
                type="button"
                data-testid="squad-start-match"
                disabled={busyAction}
                onClick={handleStartMatch}
                className="w-full min-h-[50px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-display font-bold text-base uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(6,182,212,0.28)] cursor-pointer transition-colors"
              >
                <Play className="w-5 h-5 fill-current" />
                {busyAction ? 'Starting...' : 'Start Match'}
              </button>
            ) : (
              <div className="flex flex-col gap-1.5">
                {isCloudRoom && user && (
                  <button
                    type="button"
                    data-testid="squad-ready-toggle"
                    onClick={() => void handleToggleReady()}
                    className={`w-full min-h-[42px] rounded-xl border font-display text-xs font-bold uppercase tracking-wider cursor-pointer ${
                      cloudPlayers.find((cp) => cp.uid === user.uid)?.ready === false
                        ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300 text-slate-950'
                        : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/45 text-amber-100'
                    }`}
                  >
                    {cloudPlayers.find((cp) => cp.uid === user.uid)?.ready === false
                      ? 'Mark Ready'
                      : 'Ready — Tap to Wait'}
                  </button>
                )}
                <div className="w-full min-h-[38px] rounded-xl bg-white/10 border border-white/20 text-white font-display font-bold text-[11px] uppercase tracking-wider flex items-center justify-center gap-2">
                  <Shield className="w-3.5 h-3.5 text-cyan-300" />
                  Waiting for Host...
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* CREATE / JOIN MATCH MODAL (Triggered by tapping any empty + slot) */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="slot-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/78"
        >
          <div className="relative w-full max-w-md rounded-2xl bg-[#0e1520] border border-white/20 p-6 shadow-2xl space-y-5">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              aria-label="Close modal"
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                Slot {clickedSlotIndex + 1} · {mode === 'teams' ? '3v3 Teams' : 'Free-For-All'}
              </div>
              <h2 id="slot-modal-title" className="font-display text-2xl font-bold text-white mt-0.5">
                {modalStep === 'choose' ? 'Create or Join Match' : 'Enter Room Code'}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {modalStep === 'choose'
                  ? 'Host a new room code for your friend, or enter your friend’s 4-character code to join.'
                  : 'Ask your friend for the 4-character code shown after they tap Create Match.'}
              </p>
            </div>

            {modalStep === 'choose' ? (
              <div className="space-y-3">
                {user ? (
                  <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/35 px-3 py-2 text-xs text-emerald-200 flex items-center justify-between gap-2">
                    <span className="truncate">
                      Signed in: <strong>{profile?.displayName || user.displayName || user.email}</strong>
                    </span>
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  </div>
                ) : (
                  <div
                    data-testid="squad-modal-google-box"
                    className="rounded-xl bg-[#070b10] border border-white/15 p-3 space-y-2"
                  >
                    <p className="text-[11px] text-slate-300 leading-snug">
                      Sign in with Google to host or join online rooms on 2+ phones:
                    </p>
                    <button
                      type="button"
                      data-testid="squad-modal-google-signin"
                      disabled={authBusy}
                      onClick={() => void signInWithGoogle()}
                      className="w-full min-h-[44px] rounded-lg bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-950 font-display text-sm font-bold uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <LogIn className="w-4 h-4" />
                      {authBusy ? 'Opening Google...' : 'Sign in with Google'}
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={() => void signInWithGoogleRedirect()}
                        className="flex-1 min-h-[34px] rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-[11px] font-medium text-cyan-100 inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Full-Page Sign-In
                      </button>
                      {authBusy && (
                        <button
                          type="button"
                          onClick={resetAuthBusy}
                          className="min-h-[34px] px-3 rounded-lg bg-white/10 hover:bg-white/18 text-[11px] text-slate-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                    {isEmbeddedPreview && (
                      <p className="text-[10px] text-amber-200 leading-snug">
                        Tip: In-app previews can block popups. Use Full-Page Sign-In or open this link in Chrome/Safari.
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="squad-create-pass-input"
                    className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-slate-400 mb-1"
                  >
                    <Lock className="w-3 h-3 text-amber-300" />
                    Optional 4-Digit Room Password
                  </label>
                  <input
                    id="squad-create-pass-input"
                    type="text"
                    inputMode="numeric"
                    value={createPassInput}
                    onChange={(e) => setCreatePassInput(sanitizePasscode(e.target.value))}
                    maxLength={4}
                    placeholder="Blank = Open room"
                    className="w-full min-h-[44px] rounded-xl bg-[#070b10] border border-white/18 px-3 text-center font-mono text-base font-bold tracking-[0.3em] text-white placeholder:tracking-normal placeholder:font-normal placeholder:text-xs focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <button
                  type="button"
                  data-testid="modal-create-match"
                  disabled={busyAction || authBusy}
                  onClick={handleCreateCloudMatch}
                  className="w-full min-h-[54px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-display font-bold text-base uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Cloud className="w-5 h-5" />
                  {user
                    ? busyAction
                      ? 'Creating Room...'
                      : 'Create Match (2 Phones)'
                    : authBusy
                      ? 'Signing In...'
                      : 'Sign In & Create Match'}
                </button>

                <button
                  type="button"
                  data-testid="modal-join-match"
                  onClick={() => {
                    setActionError(null);
                    setModalStep('join');
                  }}
                  className="w-full min-h-[54px] rounded-xl bg-white/10 hover:bg-white/18 border border-white/25 text-white font-display font-bold text-base uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <UserPlus className="w-5 h-5 text-cyan-300" />
                  Join Match
                </button>

                {!user && (
                  <button
                    type="button"
                    data-testid="modal-create-local"
                    onClick={handleCreateLocalMatch}
                    className="w-full py-2.5 text-[11px] font-mono text-slate-400 hover:text-cyan-300 cursor-pointer transition-colors"
                  >
                    Or create same-browser test room (no sign-in needed)
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={handleJoinMatchSubmit} className="space-y-4">
                <div>
                  <label htmlFor="modal-room-code-input" className="block text-[11px] font-mono uppercase text-slate-400 mb-1.5">
                    4-Character Room Code
                  </label>
                  <input
                    id="modal-room-code-input"
                    type="text"
                    autoFocus
                    value={joinInput}
                    onChange={(e) => setJoinInput(normalizeRoomCode(e.target.value))}
                    maxLength={4}
                    placeholder="KTQ8"
                    className="w-full min-h-[54px] rounded-xl bg-[#070b10] border border-cyan-400/50 px-4 text-center font-mono text-3xl font-bold tracking-[0.35em] uppercase text-white focus:outline-none focus:border-cyan-300"
                  />
                </div>

                <div>
                  <label htmlFor="modal-room-pass-input" className="flex items-center gap-1 text-[11px] font-mono uppercase text-slate-400 mb-1.5">
                    <Lock className="w-3 h-3 text-amber-300" />
                    4-Digit Password (if required)
                  </label>
                  <input
                    id="modal-room-pass-input"
                    type="text"
                    inputMode="numeric"
                    value={joinPassInput}
                    onChange={(e) => setJoinPassInput(sanitizePasscode(e.target.value))}
                    maxLength={4}
                    placeholder="Leave blank if open"
                    className="w-full min-h-[44px] rounded-xl bg-[#070b10] border border-white/18 px-4 text-center font-mono text-base font-bold tracking-[0.28em] text-white placeholder:tracking-normal placeholder:font-normal placeholder:text-xs focus:outline-none focus:border-cyan-300"
                  />
                </div>

                {user ? (
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="w-full min-h-[50px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-display font-bold text-base uppercase tracking-wide cursor-pointer"
                  >
                    {busyAction ? 'Joining...' : 'Join Cloud Match'}
                  </button>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={busyAction || authBusy}
                      onClick={handleJoinWithGoogle}
                      className="w-full min-h-[50px] rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-950 font-display font-bold text-sm uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <LogIn className="w-4 h-4" />
                      {authBusy ? 'Signing In...' : 'Sign in with Google & Join'}
                    </button>
                    <button
                      type="submit"
                      className="w-full min-h-[42px] rounded-xl bg-white/8 hover:bg-white/14 border border-white/15 text-xs font-medium text-slate-200 cursor-pointer"
                    >
                      Join Same-Browser Local Room
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setModalStep('choose')}
                  className="w-full text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  ← Back to Create / Join
                </button>
              </form>
            )}

            {(actionError || authError) && (
              <p className="rounded-lg bg-rose-500/15 border border-rose-400/35 px-3 py-2 text-xs text-rose-200">
                {actionError || authError}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
