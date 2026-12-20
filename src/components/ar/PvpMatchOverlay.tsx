'use client';

import Link from 'next/link';
import { Crosshair, Eye, ShieldAlert, Skull, Trophy, Users } from 'lucide-react';
import type { CloudPlayerDoc, CloudRoomDoc } from '@/src/lib/cloudRooms';
import type { PersonOcclusionResult } from '@/src/lib/engine/pvpRules';

interface PvpMatchOverlayProps {
  cloudRoom: CloudRoomDoc | null;
  cloudPlayers: CloudPlayerDoc[];
  selfUid: string;
  countdownLeft: number;
  occlusion: PersonOcclusionResult | null;
  selectedTargetUid: string;
  onSelectTarget: (uid: string) => void;
  onFireTag: () => void;
  tagBusy: boolean;
  lastTagStatus: string | null;
}

export default function PvpMatchOverlay({
  cloudRoom,
  cloudPlayers,
  selfUid,
  countdownLeft,
  occlusion,
  selectedTargetUid,
  onSelectTarget,
  onFireTag,
  tagBusy,
  lastTagStatus,
}: PvpMatchOverlayProps) {
  if (!cloudRoom) return null;

  const selfPlayer = cloudPlayers.find((p) => p.uid === selfUid) || null;
  const opponents = cloudPlayers.filter((p) => {
    if (p.uid === selfUid || !p.alive) return false;
    if (cloudRoom.mode === 'teams' && selfPlayer) {
      return p.team !== selfPlayer.team;
    }
    return true;
  });
  const aliveCount = cloudPlayers.filter((p) => p.alive).length;
  const rankedPlayers = [...cloudPlayers].sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (a.kills !== b.kills) return b.kills - a.kills;
    return b.score - a.score;
  });

  // Synchronized 10s hide countdown
  if (cloudRoom.status === 'countdown' && countdownLeft > 0) {
    return (
      <div
        data-testid="pvp-countdown-overlay"
        className="fixed inset-0 z-40 pointer-events-none flex flex-col items-center justify-center bg-[#070b10]/55 px-6 text-center"
      >
        <div className="font-mono text-xs font-bold uppercase tracking-[0.3em] text-amber-300">
          Hide &amp; Take Position
        </div>
        <div className="font-display text-8xl sm:text-9xl font-extrabold text-white tabular-nums leading-none my-2 drop-shadow-[0_6px_30px_rgba(242,183,5,0.4)]">
          {countdownLeft}
        </div>
        <div className="font-mono text-xs text-slate-200 max-w-xs">
          Room {cloudRoom.code} · {cloudPlayers.length} players locking in. Match starts automatically!
        </div>
      </div>
    );
  }

  // Victory / Match Complete podium
  if (cloudRoom.status === 'finished') {
    const isWinner = cloudRoom.winnerUid === selfUid;
    return (
      <div
        data-testid="pvp-finished-overlay"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#070b10]/85 p-4"
      >
        <div className="w-full max-w-md rounded-2xl bg-[#0e1520] border border-amber-400/45 p-5 space-y-4 shadow-2xl">
          <div className="text-center space-y-1">
            <Trophy className="w-10 h-10 text-amber-300 mx-auto" />
            <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-amber-300">
              Match Complete · Room {cloudRoom.code}
            </div>
            <h2 className="font-display text-3xl font-extrabold uppercase text-white">
              {isWinner ? 'Victory!' : `${cloudRoom.winnerName || 'Winner'} Wins`}
            </h2>
          </div>

          <div className="space-y-1.5">
            {rankedPlayers.map((p, idx) => (
              <div
                key={p.uid}
                className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                  p.uid === selfUid
                    ? 'bg-cyan-500/15 border-cyan-400/45'
                    : 'bg-black/35 border-white/10'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono font-bold text-amber-300 w-5">#{idx + 1}</span>
                  <span className="font-display font-bold text-white truncate">{p.name}</span>
                  {p.uid === selfUid && (
                    <span className="font-mono text-[9px] text-cyan-300 uppercase">You</span>
                  )}
                </div>
                <div className="flex items-center gap-3 font-mono text-[11px] shrink-0 tabular-nums">
                  <span className="text-rose-300">{p.kills} K</span>
                  <span className="text-amber-200">{p.score} PTS</span>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Link
              href={`/squad?mode=${cloudRoom.mode}`}
              className="min-h-[44px] rounded-xl bg-[#F2B705] hover:bg-[#FFC928] text-slate-950 font-display text-sm font-bold uppercase tracking-wide flex items-center justify-center gap-1.5"
            >
              <Users className="w-4 h-4" />
              Squad Lobby
            </Link>
            <Link
              href="/"
              className="min-h-[44px] rounded-xl bg-white/10 hover:bg-white/18 border border-white/18 text-white font-display text-sm font-bold uppercase tracking-wide flex items-center justify-center"
            >
              Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Eliminated / Spectator state
  if (selfPlayer && !selfPlayer.alive) {
    return (
      <div
        data-testid="pvp-eliminated-overlay"
        className="fixed inset-x-4 top-20 z-40 max-w-sm mx-auto rounded-2xl bg-[#1b1015]/92 border border-rose-400/50 p-4 text-center shadow-2xl space-y-2"
      >
        <div className="inline-flex items-center gap-1.5 font-display text-lg font-extrabold uppercase text-rose-300">
          <Skull className="w-5 h-5" />
          Eliminated
        </div>
        <p className="text-xs text-slate-200">
          Tagged by <strong className="text-white">{selfPlayer.eliminatedByName || 'Opponent'}</strong>.
        </p>
        <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-300">
          <Eye className="w-3.5 h-3.5 text-cyan-300" />
          Spectating · {aliveCount} alive
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Live Person / Cover Detection Bounding Box */}
      {occlusion?.targetBox && (
        <div
          className={`fixed z-20 pointer-events-none rounded-md border-2 transition-all duration-100 ${
            occlusion.blocked
              ? 'border-amber-400/90 bg-amber-400/10'
              : occlusion.reason === 'clear'
                ? 'border-emerald-400 bg-emerald-400/10'
                : 'border-cyan-300/80'
          }`}
          style={{
            left: `${occlusion.targetBox.x * 100}%`,
            top: `${occlusion.targetBox.y * 100}%`,
            width: `${occlusion.targetBox.width * 100}%`,
            height: `${occlusion.targetBox.height * 100}%`,
          }}
        >
          <span
            className={`absolute -top-5 left-0 px-1.5 py-0.5 rounded font-mono text-[9px] font-bold uppercase whitespace-nowrap ${
              occlusion.blocked
                ? 'bg-amber-400 text-slate-950'
                : occlusion.isHeadshot
                  ? 'bg-rose-500 text-white'
                  : 'bg-emerald-400 text-slate-950'
            }`}
          >
            {occlusion.blocked
              ? `COVER: ${occlusion.blockedBy}`
              : occlusion.isHeadshot
                ? 'HEADSHOT LOCK'
                : 'TARGET LOCK'}
          </span>
        </div>
      )}

      {/* Live PvP Opponent Tag Control */}
      {opponents.length > 0 && (
        <div
          data-testid="pvp-target-bar"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 w-fit max-w-[92vw]"
        >
          {opponents.length > 1 && (
            <div className="flex items-center gap-1 bg-[#0b1119]/88 border border-white/15 rounded-lg p-1 overflow-x-auto max-w-full">
              {opponents.map((opp) => (
                <button
                  key={opp.uid}
                  type="button"
                  onClick={() => onSelectTarget(opp.uid)}
                  className={`px-2 py-1 rounded-md font-mono text-[10px] font-bold uppercase whitespace-nowrap cursor-pointer ${
                    selectedTargetUid === opp.uid
                      ? 'bg-rose-500 text-white'
                      : 'bg-white/8 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  {opp.name} ({opp.hp})
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            data-testid="pvp-tag-btn"
            disabled={tagBusy || Boolean(occlusion?.blocked)}
            onClick={onFireTag}
            className="min-h-[40px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-55 text-white font-display text-xs font-extrabold uppercase tracking-wider shadow-lg flex items-center gap-1.5 cursor-pointer"
          >
            {occlusion?.blocked ? (
              <>
                <ShieldAlert className="w-4 h-4" />
                Blocked by {occlusion.blockedBy}
              </>
            ) : (
              <>
                <Crosshair className="w-4 h-4" />
                Tag {opponents.find((o) => o.uid === selectedTargetUid)?.name || opponents[0].name}
              </>
            )}
          </button>

          {lastTagStatus && (
            <span className="px-2 py-0.5 rounded bg-black/75 font-mono text-[10px] text-amber-200">
              {lastTagStatus}
            </span>
          )}
        </div>
      )}
    </>
  );
}
