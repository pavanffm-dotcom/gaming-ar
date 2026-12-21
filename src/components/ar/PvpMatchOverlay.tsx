'use client';

import Link from 'next/link';
import { ChevronLeft, ChevronRight, Crosshair, Eye, MapPin, ShieldAlert, Skull, Trophy, Users } from 'lucide-react';
import type { CloudPlayerDoc, CloudRoomDoc } from '@/src/lib/cloudRooms';
import {
  computeBearingDeg,
  computeDistanceMeters,
  computeRelativeAngleDeg,
  formatDistanceMeters,
  headingToCardinal,
  isTargetInForwardCone,
  isValidGeoPoint,
  projectBearingToRadarX,
  type GeoPoint,
} from '@/src/lib/engine/geoRadar';
import { resolvePvpShotGate, type PersonOcclusionResult } from '@/src/lib/engine/pvpRules';
import type { DetectorStatus } from '@/src/lib/personDetector';

interface PvpMatchOverlayProps {
  cloudRoom: CloudRoomDoc | null;
  cloudPlayers: CloudPlayerDoc[];
  selfUid: string;
  selfGeo: GeoPoint | null;
  selfHeadingDeg: number;
  gpsStatus: 'idle' | 'active' | 'denied' | 'unavailable';
  onRequestGps: () => void;
  countdownLeft: number;
  occlusion: PersonOcclusionResult | null;
  detectorStatus: DetectorStatus;
  cameraActive: boolean;
  selectedTargetUid: string;
  onSelectTarget: (uid: string) => void;
  onFireTag: () => void;
  tagBusy: boolean;
  lastTagStatus: string | null;
  lastIncomingHit: string | null;
}

export default function PvpMatchOverlay({
  cloudRoom,
  cloudPlayers,
  selfUid,
  selfGeo,
  selfHeadingDeg,
  gpsStatus,
  onRequestGps,
  countdownLeft,
  occlusion,
  detectorStatus,
  cameraActive,
  selectedTargetUid,
  onSelectTarget,
  onFireTag,
  tagBusy,
  lastTagStatus,
  lastIncomingHit,
}: PvpMatchOverlayProps) {
  const selfPlayer = cloudPlayers.find((p) => p.uid === selfUid) || null;
  const opponents = cloudPlayers.filter((p) => {
    if (p.uid === selfUid || !p.alive) return false;
    if (cloudRoom?.mode === 'teams' && selfPlayer) {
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
  if (cloudRoom?.status === 'countdown' && countdownLeft > 0) {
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
          Room {cloudRoom.code} · {cloudPlayers.length} real players · Zero bots. Take cover now!
        </div>
      </div>
    );
  }

  // Victory / Match Complete podium
  if (cloudRoom?.status === 'finished') {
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
          Shot by <strong className="text-white">{selfPlayer.eliminatedByName || 'Opponent'}</strong>.
        </p>
        <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-300">
          <Eye className="w-3.5 h-3.5 text-cyan-300" />
          Spectating · {aliveCount} alive
        </div>
      </div>
    );
  }

  // Compute real-time phone-to-phone GPS bearings & distances for the Light Wars AR compass radar
  const radarPings = opponents
    .map((opp) => {
      if (!selfGeo || !isValidGeoPoint(opp.lat, opp.lng)) {
        return { opp, hasGps: false, distLabel: '', relDeg: 0, radarX: 0.5, inCone: false };
      }
      const targetGeo = { lat: opp.lat as number, lng: opp.lng as number };
      const distM = computeDistanceMeters(selfGeo, targetGeo);
      const bearing = computeBearingDeg(selfGeo, targetGeo);
      const relDeg = computeRelativeAngleDeg(bearing, selfHeadingDeg);
      return {
        opp,
        hasGps: true,
        distLabel: formatDistanceMeters(distM),
        relDeg,
        radarX: projectBearingToRadarX(relDeg, 65),
        inCone: isTargetInForwardCone(relDeg, 22),
      };
    });

  const activeTarget = opponents.find((o) => o.uid === selectedTargetUid) || opponents[0] || null;
  const activePing = activeTarget ? radarPings.find((p) => p.opp.uid === activeTarget.uid) || null : null;
  const shotGate = resolvePvpShotGate({
    occlusion,
    targetHasGps: Boolean(activePing?.hasGps),
    targetRelBearingDeg: activePing?.relDeg ?? 180,
  });
  const canHit = shotGate.allowed;
  const statusLabel = shotGate.mode === 'blocked'
    ? `COVER: ${shotGate.blockedBy}`
    : shotGate.mode === 'camera'
      ? shotGate.isCrit
        ? 'HEADSHOT LOCK'
        : 'TARGET LOCK'
      : shotGate.mode === 'gps'
        ? `GPS LOCK · ${activePing?.distLabel || ''}`.trim()
        : !cameraActive
          ? gpsStatus === 'active'
            ? 'GPS RADAR LIVE'
            : 'PVP · REAL-WORLD'
          : detectorStatus === 'loading'
            ? 'AI LOADING...'
            : detectorStatus === 'failed'
              ? gpsStatus === 'active'
                ? 'GPS RADAR LIVE'
                : 'WALL COVER ONLY'
              : 'SCANNING...';

  return (
    <>
      {/* Light Wars AR Tactical Compass Radar (live phone-to-phone GPS bearing & distance) */}
      <div
        data-testid="pvp-compass-radar"
        className="fixed top-[74px] min-[820px]:top-2.5 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center gap-1 w-[min(56vw,220px)] min-[820px]:w-[min(42vw,290px)]"
      >
        <div className="relative w-full h-7 rounded bg-black/55 border border-white/15 overflow-hidden">
          <div className="absolute inset-y-0 left-1/2 w-[1px] bg-white/30" />
          <span className="absolute left-1/2 top-0.5 -translate-x-1/2 z-10 px-1 rounded bg-black/80 font-mono text-[8px] font-bold text-slate-200 tracking-wider">
            {headingToCardinal(selfHeadingDeg)} {Math.round(((selfHeadingDeg % 360) + 360) % 360)}°
          </span>
          {radarPings.map((ping) =>
            ping.hasGps ? (
              <div
                key={ping.opp.uid}
                className="absolute bottom-0.5 -translate-x-1/2 flex items-center gap-0.5 px-1 rounded text-[8px] font-mono font-bold uppercase whitespace-nowrap"
                style={{
                  left: `${ping.radarX * 100}%`,
                  backgroundColor: ping.inCone ? '#f43f5e' : 'rgba(15,23,42,0.88)',
                  color: ping.inCone ? '#ffffff' : '#fbbf24',
                  border: `1px solid ${ping.inCone ? '#fecdd3' : '#f59e0b'}`,
                }}
              >
                <span>{ping.opp.name.slice(0, 6)}</span>
                <span>{ping.distLabel}</span>
              </div>
            ) : null
          )}
        </div>
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <div
            data-testid="pvp-ai-status"
            className={`px-2 py-0.5 rounded border font-mono text-[9px] font-bold uppercase tracking-wider whitespace-nowrap ${
              shotGate.mode === 'camera'
                ? shotGate.isCrit
                  ? 'bg-rose-500/90 border-rose-200 text-white'
                  : 'bg-emerald-500/90 border-emerald-200 text-slate-950'
                : shotGate.mode === 'gps'
                  ? 'bg-rose-500/90 border-amber-200 text-white'
                  : shotGate.mode === 'blocked'
                    ? 'bg-amber-500/90 border-amber-200 text-slate-950'
                    : 'bg-black/65 border-white/20 text-slate-200'
            }`}
          >
            {statusLabel}
          </div>
          {gpsStatus !== 'active' && (
            <button
              type="button"
              data-testid="pvp-gps-btn"
              onClick={onRequestGps}
              className="px-2 py-0.5 rounded border border-amber-300/65 bg-amber-500/85 hover:bg-amber-400 text-slate-950 font-mono text-[9px] font-extrabold uppercase tracking-wider whitespace-nowrap flex items-center gap-1 cursor-pointer"
            >
              <MapPin className="w-2.5 h-2.5" />
              {gpsStatus === 'denied' ? 'GPS Blocked' : 'Enable GPS'}
            </button>
          )}
        </div>
      </div>

      {/* Live Floating AR Opponent Beacons projected from friend's phone GPS + compass bearing */}
      {radarPings
        .filter((p) => p.hasGps && Math.abs(p.relDeg) <= 35)
        .map((ping) => {
          const xPct = Math.max(12, Math.min(88, 50 + (ping.relDeg / 35) * 40));
          const locked = Math.abs(ping.relDeg) <= 18 && !occlusion?.blocked;
          return (
            <button
              key={`beacon-${ping.opp.uid}`}
              type="button"
              onClick={() => onSelectTarget(ping.opp.uid)}
              data-testid="pvp-ar-beacon"
              className="fixed top-[42%] -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-0.5 pointer-events-auto cursor-pointer"
              style={{ left: `${xPct}%` }}
            >
              <span
                className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-extrabold uppercase whitespace-nowrap shadow ${
                  locked
                    ? 'bg-rose-600/92 text-white border border-rose-200'
                    : 'bg-black/75 text-amber-200 border border-amber-400/70'
                }`}
              >
                {ping.opp.name.slice(0, 8)} · {ping.distLabel}
              </span>
              <span
                className={`w-3.5 h-3.5 rotate-45 border-2 ${
                  locked
                    ? 'border-rose-300 bg-rose-500/45 shadow-[0_0_12px_rgba(244,63,94,0.9)]'
                    : 'border-amber-300 bg-amber-400/20'
                }`}
              />
              <span className="w-12 h-1 rounded-full bg-black/70 overflow-hidden border border-white/25">
                <span
                  className="block h-full bg-rose-400"
                  style={{ width: `${Math.max(0, Math.min(100, ping.opp.hp))}%` }}
                />
              </span>
            </button>
          );
        })}

      {/* Off-axis direction indicators showing which way to turn toward your friend's phone */}
      {radarPings
        .filter((p) => p.hasGps && !p.inCone)
        .slice(0, 2)
        .map((ping, idx) => {
          const isLeft = ping.relDeg < 0;
          return (
            <div
              key={`dir-${ping.opp.uid}`}
              className={`fixed z-20 pointer-events-none flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/70 border border-amber-400/60 font-mono text-[9px] font-bold uppercase text-amber-200 ${
                isLeft ? 'left-10' : 'right-12'
              }`}
              style={{ top: `${42 + idx * 8}%` }}
            >
              {isLeft && <ChevronLeft className="w-3.5 h-3.5 text-amber-300" />}
              <span>
                {ping.opp.name.slice(0, 7)} {ping.distLabel}
              </span>
              {!isLeft && <ChevronRight className="w-3.5 h-3.5 text-amber-300" />}
            </div>
          );
        })}

      {/* Live Real-World Cover Object Outlines (chair, car, plant, door, etc.) */}
      {occlusion?.coverBoxes?.map((box, idx) => (
        <div
          key={`${box.label}-${idx}`}
          className="fixed z-20 pointer-events-none rounded border border-dashed border-amber-400/75 bg-amber-400/5"
          style={{
            left: `${box.x * 100}%`,
            top: `${box.y * 100}%`,
            width: `${box.width * 100}%`,
            height: `${box.height * 100}%`,
          }}
        >
          <span className="absolute -top-4 left-0 px-1 rounded bg-amber-500/85 text-slate-950 font-mono text-[8px] font-bold uppercase whitespace-nowrap">
            {box.label}
          </span>
        </div>
      ))}

      {/* Live Person Detection Bounding Box */}
      {occlusion?.targetBox && (
        <div
          className={`fixed z-20 pointer-events-none rounded-md border-2 transition-all duration-100 ${
            occlusion.blocked
              ? 'border-amber-400/90 bg-amber-400/10'
              : occlusion.reason === 'clear'
                ? occlusion.isHeadshot
                  ? 'border-rose-500 bg-rose-500/10'
                  : 'border-emerald-400 bg-emerald-400/10'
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
                : occlusion.reason === 'clear'
                  ? occlusion.isHeadshot
                    ? 'bg-rose-500 text-white'
                    : 'bg-emerald-400 text-slate-950'
                  : 'bg-cyan-400 text-slate-950'
            }`}
          >
            {occlusion.blocked
              ? `COVER: ${occlusion.blockedBy}`
              : occlusion.reason === 'clear'
                ? occlusion.isHeadshot
                  ? 'HEADSHOT LOCK'
                  : 'TARGET LOCK'
                : 'AIM CENTER'}
          </span>
        </div>
      )}

      {/* Incoming Gun Hit Alert (when opponent's phone damages your phone!) */}
      {lastIncomingHit && (
        <div
          data-testid="pvp-incoming-hit"
          className="fixed top-[132px] min-[820px]:top-[72px] left-1/2 -translate-x-1/2 z-30 pointer-events-none px-3 py-1 rounded bg-rose-600/92 border border-rose-200 font-mono text-[10px] font-extrabold uppercase tracking-wider text-white shadow-lg whitespace-nowrap"
        >
          {lastIncomingHit}
        </div>
      )}

      {/* Live Feedback Toast (BLOCKED / HIT / ELIMINATED) */}
      {lastTagStatus && (
        <div
          data-testid="pvp-tag-feedback"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-2.5 py-1 rounded bg-black/80 border border-white/20 font-mono text-[10px] font-bold uppercase tracking-wide text-amber-200 whitespace-nowrap"
        >
          {lastTagStatus}
        </div>
      )}

      {/* Live PvP Opponent HP & Target Control */}
      {opponents.length > 0 && (
        <div
          data-testid="pvp-target-bar"
          className="fixed bottom-28 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 w-fit max-w-[92vw]"
        >
          <div className="flex items-center gap-1 bg-[#0b1119]/88 border border-white/15 rounded-lg p-1 overflow-x-auto max-w-full">
            {opponents.map((opp) => {
              const selected = (selectedTargetUid || opponents[0].uid) === opp.uid;
              const ping = radarPings.find((p) => p.opp.uid === opp.uid);
              return (
                <button
                  key={opp.uid}
                  type="button"
                  onClick={() => onSelectTarget(opp.uid)}
                  className={`px-2 py-1 rounded-md font-mono text-[10px] font-bold uppercase whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                    selected
                      ? 'bg-rose-500/90 text-white'
                      : 'bg-white/8 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  <span>{opp.name}</span>
                  <span className="tabular-nums opacity-90">{opp.hp}HP</span>
                  {ping?.hasGps && <span className="text-amber-200">{ping.distLabel}</span>}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="pvp-tag-btn"
            disabled={tagBusy || !canHit}
            onClick={onFireTag}
            className={`min-h-[38px] px-4 rounded-xl font-display text-xs font-extrabold uppercase tracking-wider shadow-lg flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed ${
              canHit
                ? 'bg-rose-500 hover:bg-rose-400 text-white'
                : occlusion?.blocked
                  ? 'bg-amber-500/80 text-slate-950'
                  : 'bg-black/70 border border-white/20 text-slate-300'
            }`}
          >
            {shotGate.mode === 'blocked' ? (
              <>
                <ShieldAlert className="w-4 h-4" />
                Blocked: {shotGate.blockedBy}
              </>
            ) : canHit ? (
              <>
                <Crosshair className="w-4 h-4" />
                {shotGate.mode === 'camera' && shotGate.isCrit
                  ? `Headshot ${activeTarget?.name || ''}`
                  : shotGate.mode === 'gps'
                    ? `GPS Fire ${activeTarget?.name || ''}`
                    : `Fire at ${activeTarget?.name || ''}`}
              </>
            ) : (
              <>
                <Crosshair className="w-4 h-4 opacity-60" />
                Aim at {activeTarget?.name || 'Opponent'}
              </>
            )}
          </button>
        </div>
      )}
    </>
  );
}
