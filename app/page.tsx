'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Check,
  Copy,
  Play,
  ShieldCheck,
  Thermometer,
  UserPlus,
  Users,
  Wrench,
} from 'lucide-react';
import lobbyBg from '@/src/assets/images/lobby_arena_bg_1797750027447.jpg';
import SafetyModal from '@/src/components/lobby/SafetyModal';
import FullscreenButton from '@/src/components/ui/FullscreenButton';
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
    <div className="w-full h-full min-h-[210px] flex items-center justify-center text-xs font-mono text-slate-400">
      Loading 3D Weapon...
    </div>
  ),
});

const MODES: { id: GameMode; name: string; tag: string }[] = [
  { id: 'solo', name: 'Solo Arena', tag: '1P Waves' },
  { id: 'ffa', name: 'Free-For-All', tag: '2–6 Players' },
  { id: 'teams', name: '3v3 Teams', tag: 'Alpha vs Bravo' },
];

export default function LobbyPage() {
  const router = useRouter();
  const [loadout, setLoadout] = useState<LoadoutConfig>(DEFAULT_LOADOUT);
  const [mode, setMode] = useState<GameMode>('ffa');
  const [roomCode, setRoomCode] = useState<string>('');
  const [joinInput, setJoinInput] = useState<string>('');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [inviteHint, setInviteHint] = useState<string | null>(null);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [peers, setPeers] = useState<PeerPlayer[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = loadLoadout();
      setLoadout(saved);
      const urlParams =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const paramRoom = urlParams?.get('room');
      const paramMode = urlParams?.get('mode');
      const savedRoom = loadRoomSession();
      if (paramRoom && isValidRoomCode(normalizeRoomCode(paramRoom))) {
        setRoomCode(normalizeRoomCode(paramRoom));
      } else if (savedRoom) {
        setRoomCode(savedRoom.roomCode);
      } else {
        setRoomCode(generateRoomCode());
      }
      if (paramMode === 'solo' || paramMode === 'ffa' || paramMode === 'teams') {
        setMode(paramMode);
      } else if (savedRoom) {
        setMode(savedRoom.mode);
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Join BroadcastChannel room while in lobby so paired players see each other & guns live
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

  const handleSelectWeapon = (id: WeaponId) => {
    const next = { ...loadout, primaryWeapon: id };
    setLoadout(next);
    saveLoadout(next);
    roomNetcode.updateSelf({ weapon: id });
  };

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
      setRoomError('Enter a 4-letter/number code (e.g. KTQ8).');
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
        ? `${window.location.origin}/?room=${roomCode}&mode=${mode}`
        : roomCode;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setInviteHint('Link copied — friend opens it to join.');
      window.setTimeout(() => {
        setCopied(false);
        setInviteHint(null);
      }, 2600);
    } catch {
      setInviteHint(`Share code: ${roomCode}`);
      window.setTimeout(() => setInviteHint(null), 2600);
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

  const effective = computeEffectiveWeapon(loadout.primaryWeapon, loadout.attachments);
  const activeThermal = THERMAL_PROFILES[loadout.thermalProfile];
  const lobbyUrl = roomCode ? `/?room=${roomCode}&mode=${mode}` : '/';

  return (
    <div className="relative min-h-[100dvh] bg-[#070b10] text-slate-100 flex flex-col">
      {/* Atmospheric Hero Backdrop */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <Image
          src={lobbyBg}
          alt="Concrete arena interior at twilight"
          fill
          priority
          sizes="100vw"
          referrerPolicy="no-referrer"
          className="object-cover object-center opacity-48"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#070b10]/88 via-[#070b10]/72 to-[#070b10]/94" />
      </div>

      {/* Game Header: Wordmark — Quick Links — Fullscreen + Play */}
      <header className="relative z-20 flex items-center justify-between gap-4 px-4 sm:px-8 h-16 border-b border-white/10">
        <Link
          href="/"
          className="font-display text-lg font-bold tracking-wider text-white whitespace-nowrap shrink-0"
        >
          PULSEGRID AR
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
          <Link href="/gunsmith" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Gunsmith Lab
          </Link>
          <button
            type="button"
            onClick={() => setSafetyOpen(true)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Heat Mode ({activeThermal.shortLabel})
          </button>
          <Link
            href="/play?thermal=sim"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Practice Arena
          </Link>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <FullscreenButton />
          <button
            type="button"
            onClick={handleLaunch}
            data-start="true"
            className="min-h-[40px] px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-sm tracking-wide flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            PLAY
          </button>
        </div>
      </header>

      {/* Main Game Lobby Grid: Left Live 3D Armory Showcase, Right Squad Pairing */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-4 sm:px-8 py-5 sm:py-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (8/12): Live 3D Gun Showcase + 5-Gun Selector + Mode & Launch */}
        <section className="lg:col-span-8 flex flex-col gap-5">
          {/* Live 3D Weapon Stage */}
          <div className="relative rounded-2xl bg-[#0b1119]/88 border border-white/12 overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
              <div>
                <div className="font-mono text-[11px] text-cyan-300 tracking-wide">
                  Equipped Primary · {activeThermal.label}
                </div>
                <h1
                  data-testid="lobby-weapon-title"
                  className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight mt-0.5"
                >
                  {effective.name}
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  {effective.role} · Drag to rotate 360°
                </p>
              </div>
              <div className="flex items-center gap-4 text-right">
                <div>
                  <div className="font-mono text-[10px] text-slate-400">Damage</div>
                  <div
                    data-testid="lobby-weapon-dmg"
                    className="font-display text-3xl font-bold tabular-nums leading-none text-amber-300"
                  >
                    {effective.damage}
                  </div>
                </div>
                <div className="h-8 w-px bg-white/10" />
                <div>
                  <div className="font-mono text-[10px] text-slate-400">Fire Rate</div>
                  <div className="font-display text-xl font-bold tabular-nums leading-none text-white mt-1">
                    {effective.fireRate.toFixed(1)}/s
                  </div>
                </div>
                <div className="h-8 w-px bg-white/10 hidden sm:block" />
                <div className="hidden sm:block">
                  <div className="font-mono text-[10px] text-slate-400">Mag</div>
                  <div className="font-display text-xl font-bold tabular-nums leading-none text-cyan-300 mt-1">
                    {effective.magSize}
                  </div>
                </div>
              </div>
            </div>

            <div className="h-[220px] sm:h-[270px] relative">
              <GunPreviewCanvas
                weaponId={loadout.primaryWeapon}
                beamColor={loadout.beamColor}
                attachments={loadout.attachments}
                compact
              />
            </div>

            {/* 5-Gun Quick Armory Bar (direct selection right on lobby!) */}
            <div className="border-t border-white/10 bg-[#080d14]/80 p-3">
              <div className="flex items-center justify-between px-1 mb-2">
                <span className="text-[11px] font-medium text-slate-300">
                  Choose Your 3D Blaster (5 Models)
                </span>
                <Link
                  href="/gunsmith"
                  className="text-[11px] font-medium text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
                >
                  <Wrench className="w-3 h-3" />
                  Customize Mods &amp; Color
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {WEAPON_ORDER.map((id, idx) => {
                  const w = WEAPON_CATALOG[id];
                  const active = loadout.primaryWeapon === id;
                  const dmgPct = Math.round((w.damage / 65) * 100);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectWeapon(id)}
                      className={`text-left rounded-xl p-2.5 border transition-colors cursor-pointer ${
                        active
                          ? 'bg-cyan-500/18 border-cyan-400 text-white'
                          : 'bg-[#0e1520]/90 border-white/10 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] text-slate-400">#{idx + 1}</span>
                        <span className="font-mono text-xs font-bold tabular-nums text-amber-300">
                          {w.damage}
                        </span>
                      </div>
                      <div className="font-display text-xs font-bold mt-1 truncate">{w.name}</div>
                      <div className="mt-1.5 h-1 w-full bg-white/10 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${active ? 'bg-cyan-400' : 'bg-amber-400/70'}`}
                          style={{ width: `${dmgPct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Mode Selector + Big Launch Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
            <div className="sm:col-span-7 grid grid-cols-3 gap-2">
              {MODES.map((m) => {
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`rounded-xl p-3 border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/16 border-cyan-400 text-white'
                        : 'bg-[#0c121b]/90 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="font-display text-sm font-bold leading-tight">{m.name}</div>
                    <div className="font-mono text-[10px] text-slate-400 mt-1">{m.tag}</div>
                  </button>
                );
              })}
            </div>

            <div className="sm:col-span-5 flex gap-2">
              <button
                type="button"
                onClick={handleLaunch}
                className="flex-1 min-h-[56px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-base tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-[0_0_24px_rgba(6,182,212,0.22)]"
              >
                <Play className="w-5 h-5 fill-current" />
                START MATCH
              </button>
              <button
                type="button"
                onClick={() => setSafetyOpen(true)}
                aria-label="Open safety and thermal heat settings"
                title="Camera & Heat Mode"
                className="min-h-[56px] min-w-[56px] rounded-xl bg-[#0c121b]/90 hover:bg-[#16202f] border border-white/15 flex flex-col items-center justify-center text-slate-200 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="font-mono text-[9px] mt-0.5">{activeThermal.id.toUpperCase()}</span>
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN (4/12): Crystal-Clear 2-Player Squad Pairing Panel */}
        <aside className="lg:col-span-4 rounded-2xl bg-[#0b1119]/92 border border-white/12 p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-400" />
              <h2 className="font-display text-lg font-bold text-white">Pair Players</h2>
            </div>
            <span className="font-mono text-xs text-emerald-300 tabular-nums">
              {peers.length} Joined
            </span>
          </div>

          {/* Step 1: Callsign + Room Code */}
          <div className="space-y-3">
            <div>
              <label htmlFor="player-callsign" className="block text-[11px] font-medium text-slate-400 mb-1">
                1. Your Player Name
              </label>
              <input
                id="player-callsign"
                type="text"
                value={loadout.playerName}
                onChange={(e) => handleNameChange(e.target.value)}
                maxLength={16}
                className="w-full min-h-[42px] rounded-xl bg-[#070b10] border border-white/15 px-3 text-sm text-white focus:outline-none focus:border-cyan-400"
                placeholder="Agent-01"
              />
            </div>

            <div className="rounded-xl bg-[#070b10] border border-cyan-500/30 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-mono text-slate-400">2. Share Room Code</div>
                  <div
                    data-testid="active-room-code"
                    className="font-mono text-2xl font-bold tracking-[0.22em] text-cyan-300 tabular-nums mt-0.5"
                  >
                    {roomCode || '----'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="min-h-[38px] px-3 rounded-lg bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/50 text-xs font-semibold text-cyan-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateRoom}
                    className="min-h-[38px] px-2.5 rounded-lg border border-white/15 hover:bg-white/5 text-xs text-slate-300 cursor-pointer whitespace-nowrap"
                  >
                    New
                  </button>
                </div>
              </div>
              {inviteHint && (
                <p className="mt-2 text-[11px] font-mono text-emerald-300">{inviteHint}</p>
              )}
              <Link
                href={lobbyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2.5 w-full min-h-[38px] rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5 text-cyan-300" />
                Open 2nd Player Tab (Test Pair)
              </Link>
            </div>
          </div>

          {/* Join Friend's Code */}
          <form onSubmit={handleJoinRoom} className="space-y-1.5 pt-1">
            <label htmlFor="join-room-input" className="block text-[11px] font-medium text-slate-400">
              Or Join Friend&apos;s Code
            </label>
            <div className="flex items-center gap-2">
              <input
                id="join-room-input"
                type="text"
                value={joinInput}
                onChange={(e) => setJoinInput(normalizeRoomCode(e.target.value))}
                placeholder="KTQ8"
                maxLength={4}
                className="flex-1 min-h-[40px] rounded-xl bg-[#070b10] border border-white/15 px-3 font-mono text-sm tracking-[0.2em] uppercase text-white focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Join
              </button>
            </div>
            {roomError && <p className="text-xs text-rose-400">{roomError}</p>}
          </form>

          {/* Visual Player Slots (shows each player's chosen gun!) */}
          <div className="pt-3 border-t border-white/10 space-y-2">
            <div className="text-[11px] font-medium text-slate-400">3. Squad Roster &amp; Guns</div>

            {peers.map((p, idx) => {
              const wSpec = WEAPON_CATALOG[p.weapon as WeaponId] || WEAPON_CATALOG.rifle;
              return (
                <div
                  key={p.id}
                  className="rounded-xl bg-[#101824] border border-white/12 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: p.beamHex }}
                      />
                      <span className="font-semibold text-sm text-white truncate">
                        P{idx + 1} · {p.name}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5 pl-4">
                      {wSpec.name} · {wSpec.damage} DMG
                    </div>
                  </div>
                  <span className="font-mono text-[10px] font-semibold text-emerald-300 shrink-0">
                    {mode === 'teams' ? (p.team === 'alpha' ? 'ALPHA' : 'BRAVO') : 'READY'}
                  </span>
                </div>
              );
            })}

            {/* Always show an open Player 2 slot when alone so joining is crystal clear */}
            {peers.length < 2 && (
              <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-slate-300">P2 · Waiting for friend...</div>
                  <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                    Friend enters code {roomCode} &amp; picks their own gun
                  </div>
                </div>
                <span className="font-mono text-[10px] text-slate-500 shrink-0">OPEN</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSafetyOpen(true)}
              className="w-full pt-1 text-[11px] font-mono text-slate-400 hover:text-cyan-300 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Thermometer className="w-3.5 h-3.5 text-emerald-400" />
              Thermal Guard: {activeThermal.label} ({activeThermal.shortLabel})
            </button>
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
