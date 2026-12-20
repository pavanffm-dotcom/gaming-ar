'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Copy, Check, Crosshair, Play, ShieldCheck, Thermometer, Users, Wrench } from 'lucide-react';
import lobbyBg from '@/src/assets/images/lobby_arena_bg_1797750027447.jpg';
import SafetyModal from '@/src/components/lobby/SafetyModal';
import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  THERMAL_PROFILES,
  type GameMode,
  type ThermalProfileId,
} from '@/src/lib/engine/rules';
import {
  createRoomSession,
  loadRoomSession,
  roomNetcode,
  type PeerPlayer,
} from '@/src/lib/netcode';
import {
  BEAM_COLORS,
  loadLoadout,
  saveLoadout,
  WEAPON_CATALOG,
  type LoadoutConfig,
} from '@/src/lib/weapons';

const MODES: { id: GameMode; name: string; detail: string }[] = [
  { id: 'solo', name: 'Solo Defense', detail: '360° drone waves & Hydra boss' },
  { id: 'ffa', name: 'Free-For-All', detail: 'Pair friends by 4-char code' },
  { id: 'teams', name: '3v3 Teams', detail: 'Alpha vs Bravo squad tagging' },
];

export default function LobbyPage() {
  const router = useRouter();
  const [loadout, setLoadout] = useState<LoadoutConfig>({
    primaryWeapon: 'rifle',
    attachments: ['cooling_vent'],
    beamColor: 'cyan',
    thermalProfile: 'eco',
    playerName: 'Agent-01',
  });
  const [mode, setMode] = useState<GameMode>('solo');
  const [roomCode, setRoomCode] = useState<string>('');
  const [joinInput, setJoinInput] = useState<string>('');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [peers, setPeers] = useState<PeerPlayer[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = loadLoadout();
      setLoadout(saved);
      const savedRoom = loadRoomSession();
      if (savedRoom) {
        setMode(savedRoom.mode);
        setRoomCode(savedRoom.roomCode);
      } else {
        setRoomCode(generateRoomCode());
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Join BroadcastChannel room while in lobby so paired friends appear immediately
  useEffect(() => {
    if (!hydrated || !roomCode || !isValidRoomCode(roomCode)) return;
    const session = createRoomSession(mode, loadout.playerName, roomCode);
    const unsub = roomNetcode.subscribePeers(setPeers);
    roomNetcode.join({
      roomCode: session.roomCode,
      mode,
      player: {
        id: session.playerId,
        name: session.playerName,
        team: session.team,
        score: 0,
        hp: 100,
        weapon: loadout.primaryWeapon,
        beamHex: BEAM_COLORS[loadout.beamColor].hex,
        lastSeen: Date.now(),
      },
    });
    return () => {
      unsub();
      roomNetcode.leave();
    };
  }, [hydrated, roomCode, mode, loadout.playerName, loadout.primaryWeapon, loadout.beamColor]);

  const handleCreateRoom = () => {
    setRoomError(null);
    const session = createRoomSession(mode, loadout.playerName);
    setRoomCode(session.roomCode);
    setJoinInput('');
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(joinInput);
    if (!isValidRoomCode(cleaned)) {
      setRoomError('Enter a 4-character room code (letters or numbers).');
      return;
    }
    setRoomError(null);
    createRoomSession(mode, loadout.playerName, cleaned);
    setRoomCode(cleaned);
    setJoinInput('');
  };

  const handleCopyInvite = async () => {
    if (!roomCode) return;
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/play?room=${roomCode}&mode=${mode}&thermal=${loadout.thermalProfile}`
        : roomCode;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleThermalSelect = (id: ThermalProfileId) => {
    const next = { ...loadout, thermalProfile: id };
    setLoadout(next);
    saveLoadout(next);
  };

  const handleNameChange = (val: string) => {
    const next = { ...loadout, playerName: val.slice(0, 16) };
    setLoadout(next);
    saveLoadout(next);
  };

  const handleLaunch = () => {
    const activeCode = isValidRoomCode(roomCode) ? roomCode : generateRoomCode();
    createRoomSession(mode, loadout.playerName, activeCode);
    router.push(`/play?room=${activeCode}&mode=${mode}&thermal=${loadout.thermalProfile}`);
  };

  const activeWeapon = WEAPON_CATALOG[loadout.primaryWeapon];
  const activeThermal = THERMAL_PROFILES[loadout.thermalProfile];

  return (
    <div className="relative min-h-[100dvh] bg-[#090d12] text-slate-100 flex flex-col">
      {/* Atmospheric Hero Backdrop */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <Image
          src={lobbyBg}
          alt="Concrete arena interior at twilight"
          fill
          priority
          sizes="100vw"
          referrerPolicy="no-referrer"
          className="object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#090d12]/95 via-[#090d12]/78 to-[#090d12]/65" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090d12] via-transparent to-[#090d12]/70" />
      </div>

      {/* Top Bar Contract: Wordmark — concise nav links — 1 primary action */}
      <header className="relative z-10 flex items-center justify-between gap-6 px-5 sm:px-8 h-16 border-b border-white/10">
        <Link
          href="/"
          className="font-display text-lg font-bold tracking-wide text-white whitespace-nowrap shrink-0"
        >
          PulseGrid AR
        </Link>

        <nav className="hidden sm:flex items-center gap-6 text-sm font-medium text-slate-300">
          <Link href="/gunsmith" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Gunsmith
          </Link>
          <button
            type="button"
            onClick={() => setSafetyOpen(true)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Calibration
          </button>
          <Link href="/play?thermal=sim" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Practice Arena
          </Link>
        </nav>

        <button
          type="button"
          onClick={handleLaunch}
          data-start="true"
          className="min-h-[40px] px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Play Now
        </button>
      </header>

      {/* Main Split Lobby Workspace */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left Hero Column */}
        <section className="lg:col-span-7 flex flex-col gap-6">
          <div>
            <p className="font-mono text-xs text-cyan-300 tracking-wide mb-3">
              Web AR Laser Tag · {activeThermal.label} ({activeThermal.shortLabel})
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-bold leading-[1.04] tracking-tight text-white [text-wrap:balance]">
              Turn any room into a 360° drone arena.
            </h1>
            <p className="mt-4 max-w-xl text-base text-slate-300 leading-relaxed">
              Pair friends with a 4-character room code, customize three blasters with visible
              damage numbers, and play cool on mobile using Eco 30fps camera mode.
            </p>
          </div>

          {/* Mode Selector */}
          <div className="space-y-2.5">
            <h2 className="text-xs font-medium text-slate-400">Select Mode</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {MODES.map((m) => {
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer min-h-[72px] ${
                      active
                        ? 'bg-cyan-500/14 border-cyan-400/80 text-white'
                        : 'bg-[#0e141d]/85 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="font-display text-sm font-semibold">{m.name}</div>
                    <div className="mt-1 text-xs text-slate-400">{m.detail}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleLaunch}
              className="min-h-[48px] px-7 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-base tracking-wide flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Enter Arena
            </button>
            <Link
              href="/gunsmith"
              className="min-h-[48px] px-5 py-3 rounded-xl bg-[#111822]/90 hover:bg-[#172130] border border-white/15 text-slate-100 font-medium text-sm flex items-center gap-2 transition-colors"
            >
              <Wrench className="w-4 h-4 text-cyan-400" />
              Gunsmith
            </Link>
            <button
              type="button"
              onClick={() => setSafetyOpen(true)}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-[#111822]/90 hover:bg-[#172130] border border-white/15 text-slate-100 font-medium text-sm flex items-center gap-2 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Safety &amp; Heat Mode
            </button>
          </div>

          {/* Active Loadout Strip (clean unboxed metadata) */}
          <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
            <span className="flex items-center gap-1.5">
              <Crosshair className="w-3.5 h-3.5 text-cyan-400" />
              Primary: <strong className="text-white">{activeWeapon.name}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="flex items-center gap-1.5">
              <span
                className="inline-block w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: BEAM_COLORS[loadout.beamColor].hex }}
              />
              {BEAM_COLORS[loadout.beamColor].name} beam
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="flex items-center gap-1.5">
              <Thermometer className="w-3.5 h-3.5 text-emerald-400" />
              {activeThermal.label}
            </span>
          </div>
        </section>

        {/* Right Squad Pairing Card */}
        <aside className="lg:col-span-5 rounded-2xl bg-[#0e1520]/90 border border-white/12 p-5 sm:p-6 space-y-5 shadow-xl">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-400" />
              <h2 className="font-display text-lg font-semibold text-white">Squad Pairing</h2>
            </div>
            <span className="font-mono text-xs text-slate-400">
              {peers.length} in room
            </span>
          </div>

          {/* Callsign */}
          <div>
            <label htmlFor="player-callsign" className="block text-xs font-medium text-slate-400 mb-1.5">
              Your Callsign
            </label>
            <input
              id="player-callsign"
              type="text"
              value={loadout.playerName}
              onChange={(e) => handleNameChange(e.target.value)}
              maxLength={16}
              className="w-full min-h-[44px] rounded-xl bg-[#090d12] border border-white/15 px-3.5 text-sm text-white focus:outline-none focus:border-cyan-400"
              placeholder="Agent-01"
            />
          </div>

          {/* Active Room Code */}
          <div className="rounded-xl bg-[#090d12] border border-white/10 p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-mono text-slate-400">Room Code</div>
              <div
                data-testid="active-room-code"
                className="font-mono text-2xl font-bold tracking-[0.22em] text-cyan-300 tabular-nums"
              >
                {roomCode || '----'}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="min-h-[40px] px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Invite'}
              </button>
              <button
                type="button"
                onClick={handleCreateRoom}
                className="min-h-[40px] px-3 rounded-lg border border-white/15 hover:bg-white/5 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                New
              </button>
            </div>
          </div>

          {/* Join Friend's Code */}
          <form onSubmit={handleJoinRoom} className="space-y-2">
            <label htmlFor="join-room-input" className="block text-xs font-medium text-slate-400">
              Join a Friend&apos;s Room
            </label>
            <div className="flex items-center gap-2">
              <input
                id="join-room-input"
                type="text"
                value={joinInput}
                onChange={(e) => setJoinInput(normalizeRoomCode(e.target.value))}
                placeholder="ABCD"
                maxLength={4}
                className="flex-1 min-h-[44px] rounded-xl bg-[#090d12] border border-white/15 px-3.5 font-mono text-sm tracking-[0.2em] uppercase text-white focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-white/12 hover:bg-white/20 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Join
              </button>
            </div>
            {roomError && <p className="text-xs text-rose-400">{roomError}</p>}
          </form>

          {/* Connected Players List */}
          <div className="pt-3 border-t border-white/10">
            <div className="text-xs font-medium text-slate-400 mb-2">Connected Players</div>
            <ul className="space-y-1.5">
              {peers.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-lg bg-white/[0.03]"
                >
                  <span className="flex items-center gap-2 text-slate-100 truncate">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: p.beamHex }}
                    />
                    <span className="truncate">{p.name}</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    {mode === 'teams' ? (p.team === 'alpha' ? 'Alpha' : 'Bravo') : WEAPON_CATALOG[p.weapon as keyof typeof WEAPON_CATALOG]?.shortName || 'Rifle'}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
              Open this room code in a second browser tab to test live local pairing instantly. Set{' '}
              <code className="font-mono text-slate-400">NEXT_PUBLIC_WS_URL</code> for cross-device
              online rooms.
            </p>
          </div>
        </aside>
      </main>

      <SafetyModal
        open={safetyOpen}
        onClose={() => setSafetyOpen(false)}
        thermalProfile={loadout.thermalProfile}
        onSelectThermal={handleThermalSelect}
      />
    </div>
  );
}
