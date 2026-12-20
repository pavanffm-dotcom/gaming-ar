'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Crosshair,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Thermometer,
  Volume2,
  VolumeX,
  Zap,
  Shield,
  Heart,
  Users,
} from 'lucide-react';
import type { FloatingDamageEvent, HudSnapshot } from '@/src/lib/engine/arenaEngine';
import { THERMAL_PROFILES, type ThermalProfileId } from '@/src/lib/engine/rules';
import type { NetMessage, PeerPlayer } from '@/src/lib/netcode';
import { BEAM_COLORS, WEAPON_CATALOG, WEAPON_ORDER, type BeamColorId, type WeaponId } from '@/src/lib/weapons';
import FullscreenButton from '../ui/FullscreenButton';

interface HudOverlayProps {
  hud: HudSnapshot;
  damageNumbers: FloatingDamageEvent[];
  roomCode: string;
  peers: PeerPlayer[];
  tagFeed: Extract<NetMessage, { type: 'tag:event' }>[];
  beamColor: BeamColorId;
  muted: boolean;
  onToggleMute: () => void;
  onStart: () => void;
  onPauseToggle: () => void;
  onCalibrate: () => void;
  onSwitchWeapon: (id: WeaponId) => void;
  onReload: () => void;
  onEmp: () => void;
  onFireDown: () => void;
  onFireUp: () => void;
  onThermalChange: (id: ThermalProfileId) => void;
  onRequestGyro: () => void;
}

const THERMAL_ORDER: ThermalProfileId[] = ['eco', 'balanced', 'hd', 'sim'];

export default function HudOverlay({
  hud,
  damageNumbers,
  roomCode,
  peers,
  tagFeed,
  beamColor,
  muted,
  onToggleMute,
  onStart,
  onPauseToggle,
  onCalibrate,
  onSwitchWeapon,
  onReload,
  onEmp,
  onFireDown,
  onFireUp,
  onThermalChange,
  onRequestGyro,
}: HudOverlayProps) {
  const [showThermalMenu, setShowThermalMenu] = useState(false);

  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const shieldPct = Math.max(0, Math.min(100, (hud.shield / Math.max(1, hud.maxShield)) * 100));
  const empReady = hud.empCooldown <= 0;
  const empRatio = empReady ? 1 : 1 - hud.empCooldown / Math.max(1, hud.empMaxCooldown);
  const reticleHex = hud.lockedTargetName ? '#f59e0b' : BEAM_COLORS[beamColor].hex;
  const bloomPx = 10 + hud.recoilBloom * 14;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none overflow-hidden">
      {/* Damage Vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-75"
          style={{
            opacity: Math.min(0.85, hud.damageFlash),
            boxShadow: 'inset 0 0 110px 36px rgba(239, 68, 68, 0.75)',
          }}
        />
      )}

      {/* Directional Hit Arc */}
      {hud.damageFlash > 0.1 && hud.damageDirAngle !== null && (
        <div
          key={hud.damageDirSeq}
          className="fixed left-1/2 top-1/2 pointer-events-none"
          style={{
            width: 156,
            height: 156,
            transform: `translate(-50%, -50%) rotate(${hud.damageDirAngle}rad)`,
          }}
        >
          <div className="mx-auto w-14 h-2.5 rounded-full bg-red-500 shadow-[0_0_16px_rgba(239,68,68,0.9)]" />
        </div>
      )}

      {/* Floating 3D-Projected Combat Damage Numbers */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        {damageNumbers.map((dmg) => (
          <div
            key={dmg.id}
            className="fixed font-display font-bold tabular-nums animate-dmg-float"
            style={{
              left: `${dmg.x}%`,
              top: `${dmg.y}%`,
              color: dmg.isCrit ? '#facc15' : dmg.isShielded ? '#7dd3fc' : '#f8fafc',
              fontSize: dmg.isCrit ? '26px' : dmg.isShielded ? '17px' : '21px',
              textShadow: '0 2px 6px rgba(0,0,0,0.95)',
            }}
          >
            {dmg.label ? (
              <span className="block text-[10px] font-mono tracking-wider text-center uppercase text-amber-300">
                {dmg.label}
              </span>
            ) : null}
            {dmg.isCrit ? `${dmg.value}!` : dmg.value}
          </div>
        ))}
      </div>

      {/* Projected Enemy HP / Shield Bars */}
      {hud.state === 'playing' &&
        hud.enemyBars.map((bar) => (
          <div
            key={bar.id}
            className="fixed pointer-events-none"
            style={{
              left: `${bar.x}px`,
              top: `${bar.y}px`,
              transform: 'translate(-50%, -100%)',
              width: bar.isBoss ? 120 : 68,
            }}
          >
            {bar.isBoss && (
              <div className="text-[10px] font-mono text-center text-amber-300 mb-0.5 whitespace-nowrap">
                {bar.name} · {bar.weakPointsLeft ?? 0} cores
              </div>
            )}
            {bar.shieldRatio > 0 && (
              <div className="h-1 w-full bg-black/70 mb-0.5 overflow-hidden rounded-full">
                <div
                  className="h-full bg-sky-400"
                  style={{ width: `${Math.round(bar.shieldRatio * 100)}%` }}
                />
              </div>
            )}
            <div className="h-1.5 w-full bg-black/75 border border-white/20 overflow-hidden rounded-full">
              <div
                className={`h-full ${bar.isBoss ? 'bg-rose-500' : 'bg-red-400'}`}
                style={{ width: `${Math.round(bar.hpRatio * 100)}%` }}
              />
            </div>
          </div>
        ))}

      {/* Active Playing HUD */}
      {hud.state === 'playing' && (
        <>
          {/* Center Dynamic Crosshair */}
          <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
            <div className="relative w-16 h-16">
              <span
                className="absolute left-1/2 top-1/2 w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{ backgroundColor: reticleHex }}
              />
              {/* Top, Bottom, Left, Right ticks */}
              <span
                className="absolute left-1/2 -translate-x-1/2 w-[2px] h-3 rounded-full"
                style={{
                  backgroundColor: reticleHex,
                  top: `calc(50% - ${bloomPx + 10}px)`,
                }}
              />
              <span
                className="absolute left-1/2 -translate-x-1/2 w-[2px] h-3 rounded-full"
                style={{
                  backgroundColor: reticleHex,
                  top: `calc(50% + ${bloomPx}px)`,
                }}
              />
              <span
                className="absolute top-1/2 -translate-y-1/2 h-[2px] w-3 rounded-full"
                style={{
                  backgroundColor: reticleHex,
                  left: `calc(50% - ${bloomPx + 10}px)`,
                }}
              />
              <span
                className="absolute top-1/2 -translate-y-1/2 h-[2px] w-3 rounded-full"
                style={{
                  backgroundColor: reticleHex,
                  left: `calc(50% + ${bloomPx}px)`,
                }}
              />
              {/* Hit marker X */}
              {hud.hitMarkerSeq > 0 && (
                <div
                  key={hud.hitMarkerSeq}
                  className="absolute left-1/2 top-1/2 w-8 h-8 animate-hit-marker"
                >
                  <span
                    className="absolute left-1/2 top-1/2 w-6 h-[2px] -translate-x-1/2 -translate-y-1/2 rotate-45"
                    style={{
                      backgroundColor:
                        hud.hitMarkerKind === 'crit'
                          ? '#facc15'
                          : hud.hitMarkerKind === 'shield'
                            ? '#38bdf8'
                            : '#ffffff',
                    }}
                  />
                  <span
                    className="absolute left-1/2 top-1/2 w-6 h-[2px] -translate-x-1/2 -translate-y-1/2 -rotate-45"
                    style={{
                      backgroundColor:
                        hud.hitMarkerKind === 'crit'
                          ? '#facc15'
                          : hud.hitMarkerKind === 'shield'
                            ? '#38bdf8'
                            : '#ffffff',
                    }}
                  />
                </div>
              )}
            </div>
            {hud.lockedTargetName && (
              <div className="mt-1 text-center font-mono text-[11px] font-semibold tracking-wide text-amber-300 whitespace-nowrap drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                {hud.lockedTargetName}
              </div>
            )}
          </div>

          {/* Wave / Action Banner */}
          {hud.bannerText && (
            <div className="fixed top-32 sm:top-20 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-lg bg-[#090d12]/92 border border-cyan-400/40 font-display text-xs sm:text-sm font-semibold tracking-wide text-cyan-100 whitespace-nowrap">
              {hud.bannerText}
            </div>
          )}

          {/* Boss Top Health Bar */}
          {hud.bossName && (
            <div className="fixed top-16 sm:top-4 left-1/2 -translate-x-1/2 w-56 sm:w-72 bg-[#090d12]/85 border border-rose-500/40 rounded-lg px-3 py-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-rose-200 mb-1">
                <span className="font-semibold">{hud.bossName}</span>
                <span>{hud.bossWeakPoints} weak pts</span>
              </div>
              <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-rose-500 transition-[width] duration-100"
                  style={{ width: `${Math.round(hud.bossHpRatio * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Top-Left: HP & Shield */}
          <div className="fixed top-3 left-3 safe-pt w-[132px] sm:w-52 bg-[#090d12]/88 border border-white/10 rounded-xl px-2.5 py-2 sm:px-3 sm:py-2.5 space-y-1 sm:space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                <Heart className="w-3.5 h-3.5 text-rose-400" />
                HP
              </span>
              <span
                data-testid="hud-hp"
                className="font-mono font-semibold tabular-nums text-white"
              >
                {hud.hp}
              </span>
            </div>
            <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
              <div
                className={`h-full transition-[width] duration-150 ${
                  hpPct <= 30 ? 'bg-red-500' : 'bg-emerald-400'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs pt-0.5">
              <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                <Shield className="w-3.5 h-3.5 text-sky-400" />
                Shield
              </span>
              <span
                data-testid="hud-shield"
                className="font-mono font-semibold tabular-nums text-sky-300"
              >
                {hud.shield}
              </span>
            </div>
            <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-[width] duration-150"
                style={{ width: `${shieldPct}%` }}
              />
            </div>
          </div>

          {/* Top-Right: Wave, Score, Room & Utility Buttons */}
          <div className="fixed top-3 right-3 safe-pt flex flex-col items-end gap-2">
            <div className="bg-[#090d12]/88 border border-white/10 rounded-xl px-2.5 py-1.5 sm:px-3.5 sm:py-2 flex items-center gap-2.5 sm:gap-4">
              <div className="text-right">
                <div className="text-[9px] sm:text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                  Wave {hud.wave}
                </div>
                <div
                  data-testid="hud-score"
                  className="font-display text-lg sm:text-xl font-bold leading-none tabular-nums text-white"
                >
                  {hud.score}
                </div>
              </div>
              <div className="h-6 sm:h-7 w-px bg-white/10" />
              <div className="text-right text-[10px] sm:text-[11px] font-mono leading-tight text-slate-300">
                <div>Room {roomCode}</div>
                <div className="text-cyan-300">
                  {hud.enemiesLeft} left · {hud.combo}x
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setShowThermalMenu((v) => !v);
                }}
                aria-label="Thermal camera mode"
                className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:px-2.5 rounded-lg bg-[#090d12]/88 border border-white/15 hover:border-cyan-400/60 text-xs font-mono text-cyan-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Thermometer className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">{THERMAL_PROFILES[hud.thermalProfile].shortLabel}</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCalibrate();
                }}
                aria-label="Calibrate center"
                className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-lg bg-[#090d12]/88 border border-white/15 hover:border-cyan-400/60 text-slate-200 cursor-pointer"
              >
                <Crosshair className="w-4 h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-lg bg-[#090d12]/88 border border-white/15 hover:border-cyan-400/60 text-slate-200 cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <FullscreenButton compact />
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onPauseToggle();
                }}
                aria-label="Pause game"
                className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-lg bg-[#090d12]/88 border border-white/15 hover:border-cyan-400/60 text-slate-200 cursor-pointer"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>

            {showThermalMenu && (
              <div className="pointer-events-auto bg-[#0c121b]/95 border border-white/15 rounded-xl p-2 flex flex-col gap-1 w-44 shadow-xl">
                {THERMAL_ORDER.map((id) => {
                  const p = THERMAL_PROFILES[id];
                  const active = hud.thermalProfile === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        onThermalChange(id);
                        setShowThermalMenu(false);
                      }}
                      className={`text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between cursor-pointer ${
                        active
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <span>{p.label}</span>
                      <span className="font-mono text-[10px] opacity-80">{p.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Peer Tag Feed when friends paired */}
            {(peers.length > 1 || tagFeed.length > 0) && (
              <div className="hidden sm:flex flex-col items-end gap-1 max-w-[200px]">
                {peers.length > 1 && (
                  <div className="bg-[#090d12]/80 border border-white/10 rounded-lg px-2.5 py-1 flex items-center gap-1.5 text-[11px] font-mono text-emerald-300">
                    <Users className="w-3 h-3" />
                    {peers.length} paired
                  </div>
                )}
                {tagFeed.slice(0, 2).map((t) => (
                  <div
                    key={`${t.ts}-${t.attackerId}`}
                    className="bg-[#090d12]/80 border border-white/10 rounded px-2 py-0.5 text-[10px] font-mono text-slate-300 truncate max-w-full"
                  >
                    {t.attackerName} hit {t.targetLabel} · {t.damage}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bottom-Left: 5-Weapon Switcher, Ammo/Heat Gauge & Reload */}
          <div className="fixed bottom-3 left-3 safe-pb flex flex-col gap-2 pointer-events-auto max-w-[calc(100vw-112px)] sm:max-w-none">
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {WEAPON_ORDER.map((id, idx) => {
                const active = hud.weaponId === id;
                const w = WEAPON_CATALOG[id];
                return (
                  <button
                    key={id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSwitchWeapon(id);
                    }}
                    className={`min-h-[38px] px-1.5 sm:px-2.5 rounded-lg border text-[10px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 flex flex-col items-center justify-center leading-tight ${
                      active
                        ? 'bg-[#082f49]/95 border-cyan-400 text-white'
                        : 'bg-[#090d12]/92 border-white/20 text-slate-200 hover:text-white'
                    }`}
                  >
                    <span>
                      <span className="font-mono text-[9px] opacity-65 mr-0.5 hidden sm:inline">
                        {idx + 1}
                      </span>
                      {w.shortName}
                    </span>
                    <span className="font-mono text-[9px] text-amber-300/90 tabular-nums">
                      {w.damage}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <div className="bg-[#090d12]/85 border border-white/10 rounded-xl px-3 sm:px-3.5 py-2 min-w-[126px] sm:min-w-[148px]">
                <div className="flex items-baseline justify-between gap-2 sm:gap-3">
                  <span
                    data-testid="hud-ammo"
                    className="font-display text-xl sm:text-2xl font-bold tabular-nums leading-none text-white"
                  >
                    {hud.reloading ? '...' : hud.ammo}
                    <span className="text-[11px] font-mono text-slate-400 ml-1">/ {hud.maxAmmo}</span>
                  </span>
                  <span className="flex items-center gap-1 font-mono text-[10px] text-slate-400">
                    <Flame className={`w-3 h-3 ${hud.overheated ? 'text-red-400' : 'text-amber-400'}`} />
                    {Math.round(hud.heat * 100)}%
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      hud.overheated
                        ? 'bg-red-500'
                        : hud.heat > 0.72
                          ? 'bg-amber-400'
                          : 'bg-cyan-400'
                    }`}
                    style={{ width: `${Math.round(hud.heat * 100)}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onReload();
                }}
                aria-label="Reload weapon"
                className="min-h-[54px] min-w-[50px] flex flex-col items-center justify-center rounded-xl bg-[#090d12]/85 border border-white/15 hover:border-cyan-400/60 text-slate-200 text-[10px] font-mono cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 mb-0.5" />
                Reload
              </button>
            </div>
          </div>

          {/* Bottom-Right: EMP Cooldown & Hold-to-Fire Trigger */}
          <div className="fixed bottom-3 right-3 safe-pb flex flex-col items-end sm:flex-row sm:items-end gap-2 sm:gap-2.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              disabled={!empReady}
              onClick={(e) => {
                e.currentTarget.blur();
                onEmp();
              }}
              aria-label="Trigger EMP blast"
              className={`relative min-h-[56px] min-w-[56px] sm:min-h-[60px] sm:min-w-[60px] flex flex-col items-center justify-center rounded-2xl border overflow-hidden cursor-pointer ${
                empReady
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200 hover:bg-amber-500/30'
                  : 'bg-[#090d12]/80 border-white/15 text-slate-500 cursor-not-allowed'
              }`}
            >
              <div
                className="absolute bottom-0 left-0 right-0 bg-amber-400/15"
                style={{ height: `${Math.round(empRatio * 100)}%` }}
              />
              <Zap className="w-5 h-5 relative z-10" />
              <span className="font-mono text-[10px] font-semibold relative z-10 mt-0.5 tabular-nums">
                {empReady ? 'EMP' : `${hud.empCooldown.toFixed(1)}s`}
              </span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Hold to fire"
              onPointerDown={(e) => {
                e.preventDefault();
                onFireDown();
              }}
              onPointerUp={onFireUp}
              onPointerLeave={onFireUp}
              onPointerCancel={onFireUp}
              className="min-h-[82px] min-w-[82px] sm:min-h-[90px] sm:min-w-[90px] rounded-full bg-cyan-500/25 active:bg-cyan-400/45 border-2 border-cyan-400 text-white font-display font-bold text-sm tracking-wider flex flex-col items-center justify-center shadow-[0_0_24px_rgba(6,182,212,0.3)] cursor-pointer touch-none"
            >
              <Crosshair className="w-6 h-6 mb-0.5 text-cyan-200" />
              FIRE
            </button>
          </div>
        </>
      )}

      {/* Pre-Start Calibration & Launch Gate */}
      {hud.state === 'title' && (
        <div className="fixed inset-0 flex flex-col items-center justify-between p-6 pointer-events-auto bg-[#090d12]/65">
          <div className="w-full max-w-md flex items-center justify-between">
            <Link
              href="/"
              className="text-sm font-medium text-slate-300 hover:text-white transition-colors"
            >
              Back to Lobby
            </Link>
            <span className="font-mono text-xs text-cyan-300">
              Room {roomCode} · {THERMAL_PROFILES[hud.thermalProfile].shortLabel}
            </span>
          </div>

          <div className="w-full max-w-sm rounded-2xl bg-[#0e1520]/92 border border-white/15 p-6 text-center shadow-2xl">
            <h1 className="font-display text-3xl font-bold tracking-tight text-white">
              Ready to Deploy
            </h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              {hud.cameraActive
                ? 'Point forward to lock your center horizon, then start the wave.'
                : 'Arena Sim mode is active with zero camera heat. Drag or use arrow keys to aim.'}
            </p>

            <div className="mt-5 grid grid-cols-2 gap-2">
              {THERMAL_ORDER.map((id) => {
                const p = THERMAL_PROFILES[id];
                const active = hud.thermalProfile === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onThermalChange(id)}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-medium cursor-pointer ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                        : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="w-full min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-base tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Match
              </button>
              <button
                type="button"
                onClick={onRequestGyro}
                className="w-full min-h-[42px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-medium transition-colors cursor-pointer"
              >
                {hud.gyroActive ? 'Gyro Tracking Active' : 'Enable Mobile Gyro'}
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-400 text-center">
            Drag / Arrows Aim · Space or Fire Trigger · 1-5 Switch Guns · R Reload · E EMP · P Pause
          </p>
        </div>
      )}

      {/* Pause Modal */}
      {hud.state === 'paused' && (
        <div className="fixed inset-0 flex items-center justify-center p-4 bg-black/75 pointer-events-auto">
          <div className="w-full max-w-sm rounded-2xl bg-[#0e1520] border border-white/15 p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white">Match Paused</h2>
            <p className="mt-1 text-sm text-slate-400">
              Wave {hud.wave} · Score {hud.score}
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onPauseToggle}
                className="w-full min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={onStart}
                className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 text-white font-medium text-sm cursor-pointer"
              >
                Restart Match
              </button>
              <Link
                href="/"
                className="w-full min-h-[44px] rounded-xl border border-white/10 hover:bg-white/5 text-slate-300 font-medium text-sm flex items-center justify-center"
              >
                Return to Lobby
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {hud.state === 'gameover' && (
        <div className="fixed inset-0 flex items-center justify-center p-4 bg-black/80 pointer-events-auto">
          <div className="w-full max-w-sm rounded-2xl bg-[#0e1520] border border-rose-500/35 p-6 text-center shadow-2xl">
            <h2 className="font-display text-3xl font-bold text-white">Arena Overrun</h2>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-white/[0.04] border border-white/10 py-3 px-2">
                <div className="text-[10px] font-mono text-slate-400">Wave</div>
                <div className="font-display text-xl font-bold tabular-nums text-white">{hud.wave}</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/10 py-3 px-2">
                <div className="text-[10px] font-mono text-slate-400">Score</div>
                <div className="font-display text-xl font-bold tabular-nums text-cyan-300">{hud.score}</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/10 py-3 px-2">
                <div className="text-[10px] font-mono text-slate-400">Best</div>
                <div className="font-display text-xl font-bold tabular-nums text-amber-300">{hud.bestScore}</div>
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="w-full min-h-[46px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-base cursor-pointer"
              >
                Play Again
              </button>
              <Link
                href="/gunsmith"
                className="w-full min-h-[42px] rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium flex items-center justify-center"
              >
                Customize Weapons
              </Link>
              <Link
                href="/"
                className="w-full min-h-[42px] rounded-xl border border-white/10 hover:bg-white/5 text-slate-300 text-sm font-medium flex items-center justify-center"
              >
                Back to Lobby
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
