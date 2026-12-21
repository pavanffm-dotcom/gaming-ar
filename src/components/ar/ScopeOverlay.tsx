'use client';

import type { GameState } from '@/src/lib/engine/arenaEngine';
import { WEAPON_CATALOG, type WeaponId } from '@/src/lib/weapons';

interface ScopeOverlayProps {
  weaponId: WeaponId;
  isAiming: boolean;
  recoilBloom: number;
  state: GameState;
  lockedTargetName: string | null;
}

export default function ScopeOverlay({
  weaponId,
  isAiming,
  recoilBloom,
  state,
  lockedTargetName,
}: ScopeOverlayProps) {
  if (!isAiming || state !== 'playing') return null;

  const weapon = WEAPON_CATALOG[weaponId] ?? WEAPON_CATALOG.rifle;
  const { optic } = weapon;
  const recoilPx = Math.min(18, recoilBloom * 10);
  const dotLocked = Boolean(lockedTargetName);

  if (optic.type === 'sniper_8x') {
    const retColor = dotLocked ? '#dc2626' : '#0f172a';
    const centerGlow = dotLocked ? '#ef4444' : '#ef4444';
    return (
      <div
        data-testid="scope-overlay-sniper_8x"
        className="fixed inset-0 z-15 pointer-events-none select-none overflow-hidden flex items-center justify-center"
        aria-hidden="true"
      >
        {/* Full matte rubber eyepiece surround with circular clear aperture */}
        <svg
          className="absolute inset-0 w-full h-full"
          viewBox="0 0 1000 1000"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <mask id="sniper-aperture-mask">
              <rect x="-1000" y="-1000" width="3000" height="3000" fill="white" />
              <circle cx="500" cy="500" r="350" fill="black" />
            </mask>
            <radialGradient id="sniper-lens-vignette" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(14,165,233,0.03)" />
              <stop offset="76%" stopColor="rgba(6,18,28,0.05)" />
              <stop offset="93%" stopColor="rgba(0,0,0,0.48)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.96)" />
            </radialGradient>
            <linearGradient id="sniper-coat-gleam" x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="rgba(16,185,129,0.16)" />
              <stop offset="28%" stopColor="rgba(56,189,248,0.03)" />
              <stop offset="75%" stopColor="rgba(255,255,255,0)" />
              <stop offset="100%" stopColor="rgba(56,189,248,0.12)" />
            </linearGradient>
          </defs>

          {/* Matte anodized eyepiece body */}
          <rect
            x="-1000"
            y="-1000"
            width="3000"
            height="3000"
            fill="#030508"
            mask="url(#sniper-aperture-mask)"
          />
          {/* Subtle glass tint + anti-reflective emerald/blue edge coating */}
          <circle cx="500" cy="500" r="350" fill="url(#sniper-lens-vignette)" />
          <circle cx="500" cy="500" r="348" fill="url(#sniper-coat-gleam)" />
          {/* Machined inner bevel & reticle tube ring */}
          <circle
            cx="500"
            cy="500"
            r="350"
            fill="none"
            stroke="#1e242c"
            strokeWidth="12"
          />
          <circle
            cx="500"
            cy="500"
            r="343"
            fill="none"
            stroke="#05070a"
            strokeWidth="4"
          />
          <circle
            cx="500"
            cy="500"
            r="357"
            fill="none"
            stroke="#2f3742"
            strokeWidth="1.5"
            opacity="0.7"
          />
        </svg>

        {/* Precision Etched Mil-Dot Reticle (moves subtly on recoil) */}
        <svg
          className="relative w-[min(70vmin,700px)] h-[min(70vmin,700px)]"
          viewBox="-350 -350 700 700"
          style={{
            transform: `translateY(${-recoilPx * 0.6}px)`,
            transition: 'transform 60ms ease-out',
          }}
        >
          {/* Thin hairline main crosshairs */}
          <line x1="-220" y1="0" x2="220" y2="0" stroke={retColor} strokeWidth="1.2" opacity="0.92" />
          <line x1="0" y1="-220" x2="0" y2="235" stroke={retColor} strokeWidth="1.2" opacity="0.92" />

          {/* Heavy duplex outer posts */}
          <line x1="-350" y1="0" x2="-195" y2="0" stroke="#090c10" strokeWidth="7" />
          <line x1="195" y1="0" x2="350" y2="0" stroke="#090c10" strokeWidth="7" />
          <line x1="0" y1="205" x2="0" y2="350" stroke="#090c10" strokeWidth="7" />
          <line x1="0" y1="-350" x2="0" y2="-215" stroke="#090c10" strokeWidth="5.5" />

          {/* Subtle white edge halo so black etched lines stay visible against dark shadows */}
          <line x1="-195" y1="0" x2="195" y2="0" stroke="rgba(255,255,255,0.22)" strokeWidth="2.4" />
          <line x1="0" y1="-215" x2="0" y2="205" stroke="rgba(255,255,255,0.22)" strokeWidth="2.4" />
          <line x1="-195" y1="0" x2="195" y2="0" stroke={retColor} strokeWidth="1.25" />
          <line x1="0" y1="-215" x2="0" y2="205" stroke={retColor} strokeWidth="1.25" />

          {/* Windage mil-dots & fine hash ticks */}
          {[-150, -120, -90, -60, -30, 30, 60, 90, 120, 150].map((x) => (
            <g key={`wx-${x}`}>
              <circle cx={x} cy="0" r={Math.abs(x) % 60 === 0 ? 2.4 : 1.5} fill={retColor} />
              <line x1={x} y1="-5" x2={x} y2="5" stroke={retColor} strokeWidth="1" opacity="0.7" />
            </g>
          ))}

          {/* Elevation BDC holdover ladder (200 / 400 / 600m) */}
          {[
            { y: 36, half: 10, label: '' },
            { y: 74, half: 16, label: '2' },
            { y: 112, half: 22, label: '4' },
            { y: 152, half: 28, label: '6' },
            { y: 186, half: 18, label: '8' },
          ].map(({ y, half, label }) => (
            <g key={`ey-${y}`}>
              <line x1={-half} y1={y} x2={half} y2={y} stroke={retColor} strokeWidth="1.4" />
              {label && (
                <text
                  x={half + 8}
                  y={y + 3.5}
                  fontSize="12"
                  fontFamily="monospace"
                  fontWeight="700"
                  fill={retColor}
                  opacity="0.9"
                >
                  {label}
                </text>
              )}
            </g>
          ))}

          {/* Top mil-dots */}
          {[-35, -70, -105, -140].map((y) => (
            <circle key={`ty-${y}`} cx="0" cy={y} r="1.9" fill={retColor} />
          ))}

          {/* Stadia human-height rangefinder curve (bottom-right quadrant) */}
          <path
            d="M 80 120 L 200 120 M 80 120 L 80 112 M 110 120 L 110 110 M 145 120 L 145 106 M 175 120 L 175 101 M 200 120 L 200 94"
            fill="none"
            stroke={retColor}
            strokeWidth="1.15"
            opacity="0.72"
          />

          {/* Tiny illuminated center dot (like real FFP illuminated scopes) */}
          <circle cx="0" cy="0" r={dotLocked ? 3.2 : 2.1} fill={centerGlow} />
          <circle cx="0" cy="0" r="6" fill="none" stroke={centerGlow} strokeWidth="0.6" opacity="0.45" />
        </svg>

        {/* Minimal Turret Magnification Readout */}
        <div
          className="fixed bottom-16 sm:bottom-20 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded bg-black/75 border border-white/15 font-mono text-[10px] tracking-[0.18em] text-slate-200 uppercase"
        >
          {optic.magnificationLabel} · {optic.label}
        </div>
      </div>
    );
  }

  if (optic.type === 'holo') {
    const color = dotLocked ? '#ff2d20' : optic.reticleColor;
    return (
      <div
        data-testid="scope-overlay-holo"
        className="fixed inset-0 z-15 pointer-events-none select-none flex items-center justify-center"
        aria-hidden="true"
      >
        {/* EOTech EXPS3 Armored Rectangular Hood */}
        <div
          className="relative w-[min(78vw,430px)] h-[min(56vw,300px)] flex items-center justify-center"
          style={{
            transform: `translateY(${-recoilPx * 0.45}px)`,
            transition: 'transform 55ms ease-out',
          }}
        >
          {/* Outer protective matte hood */}
          <div
            className="absolute inset-0 rounded-[22px] border-[14px] sm:border-[18px] border-[#11151b]"
            style={{
              boxShadow:
                '0 0 0 2px #2c3542, 0 0 0 9999px rgba(0,0,0,0.34), inset 0 0 26px rgba(0,0,0,0.75)',
            }}
          />
          {/* Inner coated holo glass pane */}
          <div
            className="absolute inset-[14px] sm:inset-[18px] rounded-[10px] border border-slate-500/40 overflow-hidden"
            style={{
              background:
                'linear-gradient(135deg, rgba(14,165,233,0.08) 0%, rgba(16,185,129,0.02) 45%, rgba(255,255,255,0.04) 100%)',
            }}
          />
          {/* Side hood clamp bolts */}
          <span className="absolute -left-[2px] top-1/2 -translate-y-1/2 w-2.5 h-10 rounded-r bg-[#1c232d] border border-white/10" />
          <span className="absolute -right-[2px] top-1/2 -translate-y-1/2 w-2.5 h-10 rounded-l bg-[#1c232d] border border-white/10" />
          {/* Lower picatinny riser base */}
          <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 w-[56%] h-7 rounded-b-lg bg-[#0d1117] border-x border-b border-[#2c3542] flex items-center justify-center">
            <span className="font-mono text-[9px] font-bold tracking-[0.22em] text-slate-300/80 uppercase">
              EXPS3 · {optic.magnificationLabel}
            </span>
          </div>

          {/* Crisp Laser-Projected 68 MOA Holo Ring + 1 MOA Center Dot + BDC Drops */}
          <svg
            className="relative w-32 h-32 sm:w-40 sm:h-40"
            viewBox="-100 -100 200 200"
            style={{
              filter: `drop-shadow(0 0 4px ${color}) drop-shadow(0 0 1px rgba(255,255,255,0.7))`,
            }}
          >
            {/* Segmented crisp holographic outer ring */}
            <circle
              cx="0"
              cy="0"
              r="38"
              fill="none"
              stroke={color}
              strokeWidth="2.1"
              strokeDasharray="44 15"
              transform="rotate(-11)"
              opacity="0.95"
            />
            {/* 4 cardinal ticks protruding inward & outward */}
            <line x1="0" y1="-48" x2="0" y2="-31" stroke={color} strokeWidth="2.1" />
            <line x1="0" y1="31" x2="0" y2="48" stroke={color} strokeWidth="2.1" />
            <line x1="-48" y1="0" x2="-31" y2="0" stroke={color} strokeWidth="2.1" />
            <line x1="31" y1="0" x2="48" y2="0" stroke={color} strokeWidth="2.1" />
            {/* 1 MOA center dot + BDC drop dots */}
            <circle cx="0" cy="0" r={dotLocked ? 3.1 : 2.3} fill={color} />
            <circle cx="0" cy="11" r="1.45" fill={color} opacity="0.88" />
            <circle cx="0" cy="21" r="1.25" fill={color} opacity="0.72" />
          </svg>
        </div>
      </div>
    );
  }

  if (optic.type === 'red_dot') {
    const color = dotLocked ? '#ff2d20' : optic.reticleColor;
    return (
      <div
        data-testid="scope-overlay-red_dot"
        className="fixed inset-0 z-15 pointer-events-none select-none flex items-center justify-center"
        aria-hidden="true"
      >
        {/* Sleek Open-Frame Mini Reflex Sight */}
        <div
          className="relative w-[min(64vw,300px)] h-[min(46vw,220px)] flex items-center justify-center"
          style={{
            transform: `translateY(${-recoilPx * 0.4}px)`,
            transition: 'transform 50ms ease-out',
          }}
        >
          {/* Thin anodized chamfered bezel */}
          <div
            className="absolute inset-0 rounded-t-[44px] rounded-b-[14px] border-[9px] sm:border-[12px] border-[#151a22]"
            style={{
              boxShadow:
                '0 0 0 1.5px #384152, 0 0 0 9999px rgba(0,0,0,0.18), inset 0 0 18px rgba(0,0,0,0.55)',
            }}
          />
          {/* Anti-reflective subtle blue glass lens tint */}
          <div
            className="absolute inset-[9px] sm:inset-[12px] rounded-t-[35px] rounded-b-[6px]"
            style={{
              background:
                'linear-gradient(140deg, rgba(56,189,248,0.09) 0%, rgba(14,165,233,0.01) 50%, rgba(16,185,129,0.06) 100%)',
            }}
          />
          {/* Pedestal mount label */}
          <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 w-[50%] h-6 rounded-b-md bg-[#0e1319] border-x border-b border-[#2e3847] flex items-center justify-center">
            <span className="font-mono text-[9px] font-bold tracking-[0.2em] text-slate-300/80 uppercase">
              REFLEX · {optic.magnificationLabel}
            </span>
          </div>

          {/* Crisp 2 MOA glowing red dot + micro cardinal ticks */}
          <svg
            className="relative w-20 h-20"
            viewBox="-40 -40 80 80"
            style={{
              filter: `drop-shadow(0 0 5px ${color}) drop-shadow(0 0 1px #ffffff)`,
            }}
          >
            <circle cx="0" cy="0" r={dotLocked ? 3.8 : 2.9} fill={color} />
            <line x1="-18" y1="0" x2="-11" y2="0" stroke={color} strokeWidth="1.2" opacity="0.45" />
            <line x1="11" y1="0" x2="18" y2="0" stroke={color} strokeWidth="1.2" opacity="0.45" />
            <line x1="0" y1="11" x2="0" y2="18" stroke={color} strokeWidth="1.2" opacity="0.45" />
          </svg>
        </div>
      </div>
    );
  }

  if (optic.type === 'iron_dot') {
    const color = dotLocked ? '#ff2d20' : optic.reticleColor;
    return (
      <div
        data-testid="scope-overlay-iron_dot"
        className="fixed inset-0 z-15 pointer-events-none select-none flex items-center justify-center"
        aria-hidden="true"
      >
        {/* Trijicon RMR micro window + dual emerald tritium rear night sights */}
        <div
          className="relative w-[min(56vw,250px)] h-[min(42vw,184px)] flex items-center justify-center"
          style={{
            transform: `translateY(${-recoilPx * 0.4}px)`,
            transition: 'transform 50ms ease-out',
          }}
        >
          {/* Rounded-arch armored RMR housing */}
          <div
            className="absolute inset-0 rounded-t-[68px] rounded-b-[8px] border-[10px] sm:border-[12px] border-[#161b23]"
            style={{
              boxShadow:
                '0 0 0 1.5px #384152, 0 0 0 9999px rgba(0,0,0,0.14), inset 0 0 14px rgba(0,0,0,0.6)',
            }}
          />
          <div
            className="absolute inset-[10px] sm:inset-[12px] rounded-t-[56px] rounded-b-[3px]"
            style={{
              background:
                'linear-gradient(150deg, rgba(14,165,233,0.08) 0%, rgba(0,0,0,0) 60%, rgba(16,185,129,0.06) 100%)',
            }}
          />

          {/* Glowing 3.25 MOA Red Dot */}
          <svg
            className="relative w-16 h-16"
            viewBox="-30 -30 60 60"
            style={{
              filter: `drop-shadow(0 0 5px ${color}) drop-shadow(0 0 1px #ffffff)`,
            }}
          >
            <circle cx="0" cy="0" r={dotLocked ? 3.9 : 3.1} fill={color} />
          </svg>

          {/* Lower Slide Rear Notch + Dual Green Tritium Night-Sight Dots */}
          <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 w-[88%] flex items-end justify-between px-4">
            <div className="w-[34%] h-7 bg-[#0d1117] border border-[#2c3542] rounded-t-sm flex items-center justify-end pr-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]" />
            </div>
            <div className="pb-0.5 font-mono text-[8px] font-bold tracking-[0.2em] text-slate-300/80 uppercase">
              RMR · {optic.magnificationLabel}
            </div>
            <div className="w-[34%] h-7 bg-[#0d1117] border border-[#2c3542] rounded-t-sm flex items-center justify-start pl-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // thermal_3x — Heavy Tactical 3× Rangefinder Optic (Plasma)
  const amber = dotLocked ? '#ff453a' : optic.reticleColor;
  return (
    <div
      data-testid="scope-overlay-thermal_3x"
      className="fixed inset-0 z-15 pointer-events-none select-none flex items-center justify-center"
      aria-hidden="true"
    >
      {/* Heavy octagonal machined eyepiece mask */}
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <mask id="rf-aperture-mask">
            <rect x="-1000" y="-1000" width="3000" height="3000" fill="white" />
            <polygon
              points="310,200 690,200 810,320 810,680 690,800 310,800 190,680 190,320"
              fill="black"
            />
          </mask>
        </defs>
        <rect
          x="-1000"
          y="-1000"
          width="3000"
          height="3000"
          fill="rgba(5,8,12,0.86)"
          mask="url(#rf-aperture-mask)"
        />
        <polygon
          points="310,200 690,200 810,320 810,680 690,800 310,800 190,680 190,320"
          fill="rgba(245,158,11,0.04)"
          stroke="#273140"
          strokeWidth="12"
        />
      </svg>

      {/* Rangefinder Chevron & Stadia Reticle */}
      <svg
        className="relative w-[min(62vmin,520px)] h-[min(62vmin,520px)]"
        viewBox="-220 -220 440 440"
        style={{
          transform: `translateY(${-recoilPx * 0.55}px)`,
          filter: `drop-shadow(0 0 4px ${amber})`,
        }}
      >
        {/* Corner focus brackets */}
        <path
          d="M -110 -78 L -110 -106 L -82 -106 M 82 -106 L 110 -106 L 110 -78 M -110 78 L -110 106 L -82 106 M 82 106 L 110 106 L 110 78"
          fill="none"
          stroke={amber}
          strokeWidth="2.2"
          opacity="0.72"
        />
        {/* Crisp ACOG-style inverted chevron */}
        <path
          d="M -18 14 L 0 0 L 18 14"
          fill="none"
          stroke={amber}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="0" cy="0" r="2.2" fill="#fff7ed" />
        {/* Range BDC drop ladder */}
        <line x1="0" y1="20" x2="0" y2="112" stroke={amber} strokeWidth="1.5" opacity="0.88" />
        {[
          { y: 36, half: 14 },
          { y: 58, half: 22 },
          { y: 80, half: 30 },
          { y: 102, half: 38 },
        ].map(({ y, half }) => (
          <line key={y} x1={-half} y1={y} x2={half} y2={y} stroke={amber} strokeWidth="1.6" />
        ))}
        {/* Horizontal windage ticks */}
        <line x1="-88" y1="0" x2="-34" y2="0" stroke={amber} strokeWidth="1.4" opacity="0.8" />
        <line x1="34" y1="0" x2="88" y2="0" stroke={amber} strokeWidth="1.4" opacity="0.8" />
      </svg>

      <div className="fixed bottom-16 sm:bottom-20 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded bg-black/75 border border-amber-400/35 font-mono text-[10px] tracking-[0.18em] text-amber-200 uppercase">
        {optic.magnificationLabel} · {optic.label}
      </div>
    </div>
  );
}
