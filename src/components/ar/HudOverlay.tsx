'use client';

import Link from 'next/link';
import {
  Bomb,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Pause,
  Play,
  RotateCw,
  Shield,
  Thermometer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { FloatingDamageEvent, HudSnapshot } from '@/src/lib/engine/arenaEngine';
import { formatMatchTimer, THERMAL_PROFILES, type ThermalProfileId } from '@/src/lib/engine/rules';
import type { NetMessage, PeerPlayer } from '@/src/lib/netcode';
import { WEAPON_CATALOG, WEAPON_ORDER, type BeamColorId, type WeaponId } from '@/src/lib/weapons';
import FullscreenButton from '../ui/FullscreenButton';
import ScopeOverlay from './ScopeOverlay';

interface HudOverlayProps {
  hud: HudSnapshot;
  damageNumbers: FloatingDamageEvent[];
  roomCode: string;
  peers: PeerPlayer[];
  tagFeed: Extract<NetMessage, { type: 'tag:event' }>[];
  beamColor: BeamColorId;
  muted: boolean;
  autoWallCover: boolean;
  isPvpMode?: boolean;
  onToggleAutoWallCover: () => void;
  onToggleMute: () => void;
  onStart: () => void;
  onPauseToggle: () => void;
  onCalibrate: () => void;
  onSwitchWeapon: (id: WeaponId) => void;
  onReload: () => void;
  onGrenade: () => void;
  onAimToggle: () => void;
  onCoverToggle: () => void;
  onEmp: () => void;
  onFireDown: () => void;
  onFireUp: () => void;
  onThermalChange: (id: ThermalProfileId) => void;
  onRequestGyro: () => void;
}

const THERMAL_ORDER: ThermalProfileId[] = ['eco', 'balanced', 'hd', 'sim'];
const AMMO_SEGMENTS = 10;

export default function HudOverlay({
  hud,
  damageNumbers,
  roomCode,
  peers,
  tagFeed,
  muted,
  autoWallCover,
  isPvpMode = false,
  onToggleAutoWallCover,
  onToggleMute,
  onStart,
  onPauseToggle,
  onCalibrate,
  onSwitchWeapon,
  onReload,
  onGrenade,
  onAimToggle,
  onCoverToggle,
  onFireDown,
  onFireUp,
  onThermalChange,
  onRequestGyro,
}: HudOverlayProps) {
  const totalVitals = Math.max(0, hud.hp + hud.shield);
  const maxVitals = Math.max(1, hud.maxHp + hud.maxShield);
  const vitalPct = Math.max(0, Math.min(100, (totalVitals / maxVitals) * 100));

  const ammoRatio = Math.max(0, Math.min(1, hud.ammo / Math.max(1, hud.maxAmmo)));
  const filledSegments = Math.ceil(ammoRatio * AMMO_SEGMENTS);
  const reticleSize = hud.isAiming ? 26 : 36;
  const bloomOffset = hud.isAiming ? 6 + hud.recoilBloom * 5 : 10 + hud.recoilBloom * 12;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none overflow-hidden">
      {/* Subtle Cover Edge Glow when behind real wall or manual cover */}
      {hud.inCover && hud.state === 'playing' && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-150"
          style={{
            boxShadow: 'inset 0 0 70px 14px rgba(56, 189, 248, 0.35)',
          }}
        />
      )}

      {/* Damage Vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-75"
          style={{
            opacity: Math.min(0.85, hud.damageFlash),
            boxShadow: 'inset 0 0 110px 36px rgba(239, 68, 68, 0.78)',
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
          <div className="mx-auto w-14 h-2 rounded-full bg-red-500 shadow-[0_0_16px_rgba(239,68,68,0.95)]" />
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
              color: dmg.isCrit ? '#facc15' : dmg.isShielded ? '#7dd3fc' : '#ffffff',
              fontSize: dmg.isCrit ? '26px' : dmg.isShielded ? '18px' : '22px',
              textShadow: '0 2px 6px rgba(0,0,0,0.95)',
            }}
          >
            {dmg.label ? (
              <span className="block text-[10px] font-display tracking-wider text-center uppercase text-amber-300">
                {dmg.label}
              </span>
            ) : null}
            {dmg.isCrit ? `${dmg.value}!` : dmg.value}
          </div>
        ))}
      </div>

      {/* On-Screen Enemy Tactical Markers & Occlusion State */}
      {hud.state === 'playing' &&
        hud.enemyBars.map((bar) => (
          <div
            key={bar.id}
            className="fixed pointer-events-none flex flex-col items-center"
            style={{
              left: `${bar.x}px`,
              top: `${bar.y}px`,
              transform: 'translate(-50%, -100%)',
              width: bar.isBoss ? 124 : 58,
            }}
          >
            {bar.isBoss && (
              <div className="text-[10px] font-display font-bold tracking-wider uppercase text-white mb-0.5 whitespace-nowrap drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                {bar.name} · {bar.weakPointsLeft ?? 0} CORES
              </div>
            )}
            {bar.telegraphing && !bar.occluded && (
              <span className="mb-0.5 text-[9px] font-display font-bold tracking-widest text-red-400 uppercase drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                !
              </span>
            )}
            {bar.occluded && (
              <span className="mb-0.5 px-1.5 py-[1px] rounded-full bg-black/75 border border-white/25 text-[8px] font-display font-bold tracking-wider text-slate-200 uppercase whitespace-nowrap">
                COVER
              </span>
            )}
            {bar.shieldRatio > 0 && (
              <div className="h-[3px] w-full bg-black/60 mb-0.5 overflow-hidden rounded-full border border-white/20">
                <div
                  className="h-full bg-sky-300"
                  style={{ width: `${Math.round(bar.shieldRatio * 100)}%` }}
                />
              </div>
            )}
            <div
              className={`h-[4px] w-full overflow-hidden rounded-full border ${
                bar.occluded
                  ? 'bg-black/50 border-white/30 opacity-65'
                  : bar.isLocked
                    ? 'bg-black/70 border-white'
                    : 'bg-black/65 border-white/55'
              }`}
            >
              <div
                className={`h-full ${bar.isBoss ? 'bg-rose-400' : bar.occluded ? 'bg-slate-400' : 'bg-white'}`}
                style={{ width: `${Math.round(bar.hpRatio * 100)}%` }}
              />
            </div>
          </div>
        ))}

      {/* Off-Screen Enemy Direction Chevrons */}
      {hud.state === 'playing' &&
        hud.offscreenArrows.map((arrow) => (
          <div
            key={arrow.id}
            className="fixed pointer-events-none text-white/85 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
            style={{
              top: `${arrow.yPct}%`,
              [arrow.side]: '12px',
              transform: 'translateY(-50%)',
            }}
          >
            {arrow.side === 'left' ? (
              <ChevronLeft className="w-6 h-6 animate-pulse" />
            ) : (
              <ChevronRight className="w-6 h-6 animate-pulse" />
            )}
          </div>
        ))}

      {/* ACTIVE MATCH HUD — Minimal Tactical White/Charcoal AR Layout */}
      {hud.state === 'playing' && (
        <>
          {/* Realistic Per-Weapon ADS Optic / Scope Overlay */}
          <ScopeOverlay
            weaponId={hud.weaponId}
            isAiming={hud.isAiming}
            recoilBloom={hud.recoilBloom}
            state={hud.state}
            lockedTargetName={hud.lockedTargetName}
          />

          {/* Center Dynamic Aim Crosshair (hidden during ADS so only real optic reticle shows) + Hit Marker */}
          <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-20">
            <div className="relative" style={{ width: reticleSize * 2, height: reticleSize * 2 }}>
              {!hud.isAiming && (
                <>
                  <span
                    className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-100 ${
                      hud.lockedTargetName
                        ? 'w-2 h-2 bg-red-400 shadow-[0_0_8px_rgba(248,113,113,0.95)]'
                        : 'w-1.5 h-1.5 bg-white shadow-[0_1px_4px_rgba(0,0,0,0.9)]'
                    }`}
                  />
                  <span
                    className="absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5 bg-white/90 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                    style={{ top: `calc(50% - ${bloomOffset + 10}px)` }}
                  />
                  <span
                    className="absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5 bg-white/90 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                    style={{ top: `calc(50% + ${bloomOffset}px)` }}
                  />
                  <span
                    className="absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5 bg-white/90 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                    style={{ left: `calc(50% - ${bloomOffset + 10}px)` }}
                  />
                  <span
                    className="absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5 bg-white/90 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                    style={{ left: `calc(50% + ${bloomOffset}px)` }}
                  />
                </>
              )}
              {hud.hitMarkerSeq > 0 && (
                <div
                  key={hud.hitMarkerSeq}
                  className="absolute left-1/2 top-1/2 w-8 h-8 animate-hit-marker"
                >
                  <span
                    className="absolute left-1/2 top-1/2 w-5 h-[2px] -translate-x-1/2 -translate-y-1/2 rotate-45"
                    style={{
                      backgroundColor:
                        hud.hitMarkerKind === 'crit'
                          ? '#facc15'
                          : hud.hitMarkerKind === 'shield'
                            ? '#7dd3fc'
                            : '#ffffff',
                    }}
                  />
                  <span
                    className="absolute left-1/2 top-1/2 w-5 h-[2px] -translate-x-1/2 -translate-y-1/2 -rotate-45"
                    style={{
                      backgroundColor:
                        hud.hitMarkerKind === 'crit'
                          ? '#facc15'
                          : hud.hitMarkerKind === 'shield'
                            ? '#7dd3fc'
                            : '#ffffff',
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* TOP-LEFT: Circular Pause Button + Match Timer + Cover + Gyro + Fullscreen micro-buttons */}
          <div
            className="fixed top-3.5 safe-pt flex items-center gap-2.5 pointer-events-auto z-30"
            style={{ left: 'max(1rem, env(safe-area-inset-left))' }}
          >
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPauseToggle();
              }}
              aria-label="Pause game"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#1e242b]/80 hover:bg-[#1e242b] text-white flex items-center justify-center shadow-[0_2px_10px_rgba(0,0,0,0.45)] cursor-pointer transition-colors"
            >
              <Pause className="w-5 h-5 fill-current" />
            </button>
            <span
              data-testid="hud-timer"
              className="font-display text-lg sm:text-xl font-bold tracking-wider tabular-nums text-white"
              style={{ textShadow: '0 2px 6px rgba(0,0,0,0.85)' }}
            >
              {formatMatchTimer(hud.matchTimeRemaining)}
            </span>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onCoverToggle();
              }}
              aria-label={hud.inCover ? 'Cover active' : 'Take cover'}
              title={hud.inCover ? 'Cover active — enemy shots blocked' : 'Toggle cover guard (Q)'}
              className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                hud.inCover
                  ? 'bg-white text-slate-950 border-white shadow-[0_0_12px_rgba(255,255,255,0.55)]'
                  : 'bg-[#1e242b]/65 hover:bg-[#1e242b]/90 text-white/90 border-white/35'
              }`}
            >
              <Shield className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                if (hud.gyroActive) {
                  onCalibrate();
                } else {
                  onRequestGyro();
                }
              }}
              aria-label={hud.gyroActive ? 'Recenter AR gyro view' : 'Enable AR gyroscope'}
              title={hud.gyroActive ? 'Gyro active — tap to recenter enemies in front of you' : 'Enable AR Gyroscope'}
              className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                hud.gyroActive
                  ? 'bg-emerald-500/85 text-slate-950 border-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.5)]'
                  : 'bg-[#1e242b]/65 hover:bg-[#1e242b]/90 text-white/90 border-white/35'
              }`}
            >
              <Compass className="w-4 h-4" />
            </button>
            <FullscreenButton
              compact
              className="!rounded-full !min-h-[36px] !min-w-[36px] !w-9 !h-9 !bg-[#1e242b]/65 hover:!bg-[#1e242b]/90 !border-white/35 !text-white"
            />
          </div>

          {/* TOP-CENTER: Charcoal Tactical Status Pill (Solo mode — PvP uses the live compass radar + status badge) */}
          {!isPvpMode && hud.bannerText && (
            <div className="fixed top-16 sm:top-4 left-1/2 -translate-x-1/2 z-30 px-4 sm:px-5 py-1.5 rounded-full bg-[#1a1f24]/85 border border-white/10 font-display text-[11px] sm:text-sm font-bold tracking-wider uppercase text-white whitespace-nowrap shadow-lg">
              {hud.bannerText}
            </div>
          )}

          {/* Compact Paired Squad Scoreboard & Latest Tag Event (only visible in multiplayer matches) */}
          {peers.length > 1 && (
            <div
              data-testid="hud-paired-roster"
              className="fixed top-16 sm:top-14 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1 pointer-events-none"
            >
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-[#12171e]/78 border border-white/15">
                {peers.slice(0, 4).map((p) => (
                  <div key={p.id} className="flex items-center gap-1 text-[10px] font-mono text-white">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: p.beamHex }}
                    />
                    <span className="max-w-[60px] truncate">{p.name}</span>
                    <span className="text-amber-300 font-bold tabular-nums">{p.score}</span>
                  </div>
                ))}
              </div>
              {tagFeed[0] && (
                <div className="px-2.5 py-0.5 rounded-full bg-black/65 border border-white/15 text-[9px] font-mono uppercase tracking-wide text-cyan-200 whitespace-nowrap">
                  {tagFeed[0].attackerName} → {tagFeed[0].targetLabel} ({tagFeed[0].damage})
                </div>
              )}
            </div>
          )}

          {/* LEFT EDGE: Vertical White Health Bar + Numeric Value */}
          <div
            className="fixed top-24 sm:top-24 [@media(max-height:500px)]:top-[72px] flex flex-col items-center gap-1.5 pointer-events-none"
            style={{ left: 'max(1rem, env(safe-area-inset-left))' }}
          >
            <span
              data-testid="hud-hp"
              className="font-display text-base sm:text-lg font-bold leading-none tabular-nums text-white"
              style={{ textShadow: '0 2px 5px rgba(0,0,0,0.92)' }}
            >
              {totalVitals}
            </span>
            <div className="relative w-3 sm:w-3.5 h-36 sm:h-44 [@media(max-height:500px)]:h-24 rounded-full bg-black/35 border border-black/80 shadow-[0_0_0_1px_rgba(255,255,255,0.6)] p-[2px] flex flex-col justify-end overflow-hidden">
              <div
                className={`w-full rounded-full transition-[height] duration-150 ${
                  vitalPct <= 25 ? 'bg-red-400' : 'bg-white'
                }`}
                style={{ height: `${vitalPct}%` }}
              />
            </div>
            {hud.inCover && (
              <span className="mt-1 px-1.5 py-0.5 rounded bg-black/75 border border-white/40 font-display text-[9px] font-bold tracking-wider text-sky-200 uppercase">
                COVER
              </span>
            )}
          </div>

          {/* LOWER-LEFT: Circular Grenade Button (Solo Arena only) */}
          {!isPvpMode && (
            <div className="fixed left-[92px] sm:left-[144px] [@media(max-height:500px)]:left-[108px] bottom-[124px] sm:bottom-[108px] [@media(max-height:500px)]:bottom-[30px] pointer-events-auto">
              <button
                type="button"
                tabIndex={-1}
                disabled={hud.grenades <= 0}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onGrenade();
                }}
                aria-label="Throw grenade"
                className={`relative w-12 h-12 sm:w-14 sm:h-14 [@media(max-height:500px)]:w-12 [@media(max-height:500px)]:h-12 rounded-full border-2 flex items-center justify-center transition-all cursor-pointer shadow-[0_4px_14px_rgba(0,0,0,0.45)] ${
                  hud.grenades > 0
                    ? 'border-white bg-black/38 hover:bg-black/55 active:scale-95 text-white'
                    : 'border-white/40 bg-black/25 text-white/40 cursor-not-allowed'
                }`}
              >
                <Bomb className="w-5 h-5 sm:w-6 sm:h-6" />
                <span
                  data-testid="hud-grenades"
                  className="absolute -top-1 -right-1 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-white text-slate-950 font-display text-[11px] sm:text-xs font-extrabold flex items-center justify-center shadow"
                >
                  {hud.grenades}
                </span>
              </button>
            </div>
          )}

          {/* BOTTOM-LEFT: Large Circular AIM Button */}
          <div
            className="fixed bottom-11 sm:bottom-8 [@media(max-height:500px)]:bottom-6 safe-pb pointer-events-auto"
            style={{ left: 'max(1.25rem, env(safe-area-inset-left))' }}
          >
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onAimToggle();
              }}
              aria-label="Toggle aim down sights"
              aria-pressed={hud.isAiming}
              className={`w-[72px] h-[72px] sm:w-[86px] sm:h-[86px] [@media(max-height:500px)]:w-[68px] [@media(max-height:500px)]:h-[68px] rounded-full border-2 font-display text-xs sm:text-sm font-bold tracking-widest uppercase flex items-center justify-center transition-all cursor-pointer shadow-[0_4px_16px_rgba(0,0,0,0.4)] ${
                hud.isAiming
                  ? 'bg-white/88 border-white text-slate-950 scale-95'
                  : 'bg-black/28 hover:bg-black/42 border-white text-white'
              }`}
            >
              AIM
            </button>
          </div>

          {/* RIGHT EDGE: Ammo Counter + Segmented Vertical Bar + Reserve Mag Icons */}
          <div
            className="fixed top-20 sm:top-16 [@media(max-height:500px)]:top-4 flex flex-col items-end gap-1.5 pointer-events-none"
            style={{ right: 'max(1rem, env(safe-area-inset-right))' }}
          >
            <div
              data-testid="hud-ammo"
              className="font-display font-bold leading-none tabular-nums text-white flex items-baseline gap-0.5"
              style={{ textShadow: '0 2px 6px rgba(0,0,0,0.92)' }}
            >
              <span className="text-2xl sm:text-3xl [@media(max-height:500px)]:text-xl">
                {hud.reloading ? '··' : hud.ammo}
              </span>
              <span className="text-xs sm:text-sm text-white/85">/{hud.maxAmmo}</span>
            </div>

            <div className="flex items-end gap-2">
              {/* 3 slim vertical reserve mag clips */}
              <div className="flex items-end gap-1 pb-1">
                {[0, 1, 2].map((idx) => {
                  const available = idx < hud.reserveMags;
                  return (
                    <span
                      key={idx}
                      className={`w-1.5 h-5 sm:h-6 rounded-[1px] border transition-colors ${
                        available
                          ? hud.ammo <= Math.ceil(hud.maxAmmo * 0.25)
                            ? 'bg-rose-400 border-black/70'
                            : 'bg-white/85 border-black/70'
                          : 'bg-black/35 border-white/30'
                      }`}
                    />
                  );
                })}
              </div>

              {/* 10-segment vertical ammo bar */}
              <div className="flex flex-col-reverse gap-[2px] w-3.5 sm:w-4 p-[2px] rounded bg-black/35 border border-black/80 shadow-[0_0_0_1px_rgba(255,255,255,0.55)]">
                {Array.from({ length: AMMO_SEGMENTS }).map((_, i) => {
                  const active = i < filledSegments && !hud.reloading;
                  return (
                    <span
                      key={i}
                      className={`w-full h-2.5 sm:h-3 [@media(max-height:500px)]:h-1.5 rounded-[1px] transition-colors ${
                        active ? 'bg-white' : 'bg-white/15'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* LOWER-RIGHT: Circular Reload Button (clean vertical gap above FIRE) */}
          <div className="fixed right-[30px] sm:right-14 [@media(max-height:500px)]:right-[112px] bottom-[136px] sm:bottom-[142px] [@media(max-height:500px)]:bottom-[30px] pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onReload();
              }}
              aria-label="Reload weapon"
              className="w-12 h-12 sm:w-14 sm:h-14 [@media(max-height:500px)]:w-12 [@media(max-height:500px)]:h-12 rounded-full border-2 border-white bg-black/32 hover:bg-black/50 active:scale-95 text-white flex items-center justify-center shadow-[0_4px_14px_rgba(0,0,0,0.45)] cursor-pointer transition-all"
            >
              <RotateCw className={`w-5 h-5 sm:w-6 sm:h-6 ${hud.reloading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* BOTTOM-RIGHT: Large Circular FIRE Button */}
          <div
            className="fixed bottom-11 sm:bottom-8 [@media(max-height:500px)]:bottom-6 safe-pb pointer-events-auto"
            style={{ right: 'max(1.25rem, env(safe-area-inset-right))' }}
          >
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
              className="w-[74px] h-[74px] sm:w-[88px] sm:h-[88px] [@media(max-height:500px)]:w-[70px] [@media(max-height:500px)]:h-[70px] rounded-full border-2 border-white bg-black/30 active:bg-white/40 text-white font-display text-xs sm:text-sm font-bold tracking-widest uppercase flex items-center justify-center shadow-[0_4px_16px_rgba(0,0,0,0.45)] cursor-pointer touch-none transition-colors"
            >
              FIRE
            </button>
          </div>

          {/* BOTTOM-CENTER: Minimal Weapon Quick-Switch Strip (5 guns, zero clipping on portrait) */}
          <div className="fixed bottom-2 sm:bottom-3 left-1/2 -translate-x-1/2 safe-pb flex items-center justify-center gap-1 pointer-events-auto w-auto max-w-[calc(100vw-16px)] sm:max-w-none px-1">
            {WEAPON_ORDER.map((id) => {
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
                  className={`px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full border font-display text-[9px] sm:text-[10px] font-bold tracking-wider uppercase whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-white text-slate-950 border-white shadow'
                      : 'bg-black/50 text-white/90 border-white/30 hover:bg-black/75'
                  }`}
                >
                  {w.shortName}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* PRE-START LAUNCH GATE */}
      {hud.state === 'title' && (
        <div className="fixed inset-0 flex flex-col items-center justify-between p-6 pointer-events-auto bg-black/55">
          <div className="w-full max-w-md flex items-center justify-between">
            <Link
              href="/"
              className="text-sm font-display font-bold uppercase tracking-wider text-white/90 hover:text-white transition-colors"
            >
              ← Lobby
            </Link>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-white/80">
                Room {roomCode} · {THERMAL_PROFILES[hud.thermalProfile].shortLabel}
              </span>
              <FullscreenButton compact />
            </div>
          </div>

          <div className="w-full max-w-sm rounded-2xl bg-[#11161d]/92 border border-white/20 p-6 text-center shadow-2xl">
            <h1 className="font-display text-3xl font-bold tracking-wide uppercase text-white">
              Ready to Deploy
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
              {isPvpMode
                ? hud.cameraActive
                  ? 'Real-world PvP AR active. Aim directly at an exposed player — walls and objects block all damage.'
                  : 'Real-world PvP requires your rear camera to detect players and real cover objects.'
                : hud.cameraActive
                  ? 'Walls and real-world cover block enemy fire automatically. Hold AIM to zoom and use grenades to clear bots.'
                  : 'Arena Sim mode active with zero camera heat. Use solid cover walls to block robot shots.'}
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
                    className={`rounded-lg border px-2.5 py-2 text-xs font-display font-bold uppercase tracking-wide cursor-pointer ${
                      active
                        ? 'bg-white text-slate-950 border-white'
                        : 'bg-white/[0.04] border-white/15 text-slate-300 hover:text-white'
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
                className="w-full min-h-[48px] rounded-full bg-white hover:bg-slate-200 text-slate-950 font-display font-bold text-base uppercase tracking-widest flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Match
              </button>
              <button
                type="button"
                onClick={onRequestGyro}
                className="w-full min-h-[42px] rounded-full bg-white/10 hover:bg-white/18 border border-white/20 text-white text-xs font-display font-semibold uppercase tracking-wider transition-colors cursor-pointer"
              >
                {hud.gyroActive ? 'Gyro Tracking Active' : 'Enable Mobile Gyro'}
              </button>
            </div>
          </div>

          <p className="text-[11px] font-mono text-white/75 text-center">
            Drag/Arrows Aim · Space Fire · F/Shift ADS · G Grenade · Q Cover · R Reload · 1-5 Guns
          </p>
        </div>
      )}

      {/* PAUSE MODAL (holds extra controls so the active HUD stays pure & clean) */}
      {hud.state === 'paused' && (
        <div className="fixed inset-0 flex items-center justify-center p-4 bg-black/75 pointer-events-auto z-40">
          <div className="w-full max-w-sm rounded-2xl bg-[#12171e] border border-white/20 p-6 text-center shadow-2xl space-y-4">
            <div>
              <h2 className="font-display text-2xl font-bold uppercase tracking-wider text-white">
                Match Paused
              </h2>
              <p className="mt-1 text-xs font-mono text-slate-300">
                {isPvpMode
                  ? `Real-World PvP · Score ${hud.score} · Room ${roomCode}`
                  : `Wave ${hud.wave} · Score ${hud.score} · Room ${roomCode}`}
                {peers.length > 1 ? ` · ${peers.length} paired` : ''}
              </p>
            </div>

            {peers.length > 1 && (
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 space-y-1.5 text-left">
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  Paired Squad Scores
                </div>
                {peers.slice(0, 6).map((p, i) => (
                  <div key={p.id} className="flex items-center justify-between text-xs text-slate-100">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: p.beamHex }}
                      />
                      <span className="truncate">
                        #{i + 1} {p.name}
                      </span>
                    </span>
                    <span className="font-mono font-bold text-amber-300 tabular-nums">{p.score}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onCalibrate}
                className="min-h-[38px] rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
                Recenter
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                className="min-h-[38px] rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                {muted ? 'Unmute' : 'Mute Audio'}
              </button>
              <button
                type="button"
                onClick={onToggleAutoWallCover}
                className={`col-span-2 min-h-[38px] rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                  autoWallCover
                    ? 'bg-sky-500/20 border-sky-400/60 text-sky-100'
                    : 'bg-white/5 border-white/15 text-slate-300'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                Auto Real-Wall Cover: {autoWallCover ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {THERMAL_ORDER.map((id) => {
                const p = THERMAL_PROFILES[id];
                const active = hud.thermalProfile === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onThermalChange(id)}
                    className={`rounded-lg border py-1.5 px-1 text-[10px] font-mono flex flex-col items-center gap-0.5 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-950 border-white font-bold'
                        : 'bg-white/5 border-white/15 text-slate-300'
                    }`}
                  >
                    <Thermometer className="w-3 h-3" />
                    {id.toUpperCase()}
                    <span className="sr-only">{p.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onPauseToggle}
                className="w-full min-h-[44px] rounded-full bg-white hover:bg-slate-200 text-slate-950 font-display font-bold uppercase tracking-wider text-sm cursor-pointer"
              >
                Resume Match
              </button>
              <button
                type="button"
                onClick={onStart}
                className="w-full min-h-[40px] rounded-full bg-white/10 hover:bg-white/18 text-white font-medium text-xs uppercase tracking-wider cursor-pointer"
              >
                Restart Match
              </button>
              <Link
                href="/"
                className="w-full min-h-[40px] rounded-full border border-white/20 hover:bg-white/10 text-slate-200 font-medium text-xs uppercase tracking-wider flex items-center justify-center"
              >
                Return to Lobby
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {hud.state === 'gameover' && (
        <div className="fixed inset-0 flex items-center justify-center p-4 bg-black/80 pointer-events-auto z-40">
          <div className="w-full max-w-sm rounded-2xl bg-[#12171e] border border-white/20 p-6 text-center shadow-2xl">
            <h2 className="font-display text-3xl font-bold uppercase tracking-wider text-white">
              Arena Overrun
            </h2>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-white/[0.05] border border-white/10 py-3 px-2">
                <div className="text-[10px] font-mono text-slate-400">WAVE</div>
                <div className="font-display text-xl font-bold tabular-nums text-white">{hud.wave}</div>
              </div>
              <div className="rounded-xl bg-white/[0.05] border border-white/10 py-3 px-2">
                <div className="text-[10px] font-mono text-slate-400">SCORE</div>
                <div className="font-display text-xl font-bold tabular-nums text-white">{hud.score}</div>
              </div>
              <div className="rounded-xl bg-white/[0.05] border border-white/10 py-3 px-2">
                <div className="text-[10px] font-mono text-slate-400">BEST</div>
                <div className="font-display text-xl font-bold tabular-nums text-amber-300">{hud.bestScore}</div>
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="w-full min-h-[46px] rounded-full bg-white hover:bg-slate-200 text-slate-950 font-display font-bold uppercase tracking-widest text-base cursor-pointer"
              >
                Play Again
              </button>
              <Link
                href="/gunsmith"
                className="w-full min-h-[42px] rounded-full bg-white/10 hover:bg-white/18 text-white text-xs font-display uppercase tracking-wider flex items-center justify-center"
              >
                Customize Weapons
              </Link>
              <Link
                href="/"
                className="w-full min-h-[42px] rounded-full border border-white/20 hover:bg-white/10 text-slate-300 text-xs font-display uppercase tracking-wider flex items-center justify-center"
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
