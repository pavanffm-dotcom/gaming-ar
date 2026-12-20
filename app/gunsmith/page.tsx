'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Check, Play, RotateCcw } from 'lucide-react';
import FullscreenButton from '@/src/components/ui/FullscreenButton';
import {
  ATTACHMENT_ORDER,
  ATTACHMENTS,
  BEAM_COLORS,
  computeEffectiveWeapon,
  DEFAULT_LOADOUT,
  loadLoadout,
  saveLoadout,
  WEAPON_CATALOG,
  WEAPON_ORDER,
  type AttachmentId,
  type BeamColorId,
  type LoadoutConfig,
  type WeaponId,
} from '@/src/lib/weapons';

const GunPreviewCanvas = dynamic(() => import('@/src/components/ar/GunPreviewCanvas'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[260px] flex items-center justify-center text-xs font-mono text-slate-400">
      Loading 3D Blaster...
    </div>
  ),
});

const COLOR_ORDER: BeamColorId[] = ['cyan', 'green', 'crimson'];

export default function GunsmithPage() {
  const [loadout, setLoadout] = useState<LoadoutConfig>(DEFAULT_LOADOUT);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setLoadout(loadLoadout());
    });
    return () => {
      active = false;
    };
  }, []);

  const persist = (next: LoadoutConfig) => {
    setLoadout(next);
    saveLoadout(next);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1200);
  };

  const selectWeapon = (id: WeaponId) => {
    persist({ ...loadout, primaryWeapon: id });
  };

  const toggleAttachment = (id: AttachmentId) => {
    const exists = loadout.attachments.includes(id);
    let nextAttachments: AttachmentId[];
    if (exists) {
      nextAttachments = loadout.attachments.filter((a) => a !== id);
    } else if (loadout.attachments.length >= 2) {
      nextAttachments = [loadout.attachments[1], id];
    } else {
      nextAttachments = [...loadout.attachments, id];
    }
    persist({ ...loadout, attachments: nextAttachments });
  };

  const selectColor = (id: BeamColorId) => {
    persist({ ...loadout, beamColor: id });
  };

  const effective = computeEffectiveWeapon(loadout.primaryWeapon, loadout.attachments);

  return (
    <div className="min-h-[100dvh] bg-[#090d12] text-slate-100 flex flex-col">
      {/* Top Bar Contract */}
      <header className="flex items-center justify-between gap-6 px-5 sm:px-8 h-16 border-b border-white/10">
        <Link
          href="/"
          className="font-display text-lg font-bold tracking-wide text-white whitespace-nowrap shrink-0"
        >
          PulseGrid AR
        </Link>

        <nav className="hidden sm:flex items-center gap-6 text-sm font-medium text-slate-300">
          <Link href="/" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Lobby
          </Link>
          <span className="text-cyan-300 whitespace-nowrap shrink-0">Gunsmith</span>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <FullscreenButton />
          <Link
            href={`/play?thermal=${loadout.thermalProfile}`}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Deploy
          </Link>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Live 3D Blaster Preview + Stats */}
        <section className="lg:col-span-7 rounded-2xl bg-[#0e1520] border border-white/10 overflow-hidden">
          <div className="px-5 pt-5 flex items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs text-cyan-300">Primary Loadout</p>
              <h1 className="font-display text-3xl font-bold text-white mt-0.5">
                {effective.name}
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                {effective.role} · Drag preview to inspect 360°
              </p>
            </div>
            <div className="text-xs font-mono text-emerald-400 min-h-[20px]">
              {savedNotice ? 'Saved locally' : ''}
            </div>
          </div>

          <div className="h-[280px] sm:h-[340px] relative">
            <GunPreviewCanvas
              weaponId={loadout.primaryWeapon}
              beamColor={loadout.beamColor}
              attachments={loadout.attachments}
            />
          </div>

          {/* Numeric Spec Readouts */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-white/10 divide-y sm:divide-y-0 sm:divide-x divide-white/10">
            <div className="p-4">
              <div className="text-[11px] font-mono text-slate-400">Damage</div>
              <div
                data-testid="stat-damage"
                className="font-display text-2xl font-bold tabular-nums text-white mt-0.5"
              >
                {effective.damage}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-mono text-slate-400">Fire Rate</div>
              <div className="font-display text-2xl font-bold tabular-nums text-white mt-0.5">
                {effective.fireRate.toFixed(1)}/s
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-mono text-slate-400">Magazine</div>
              <div
                data-testid="stat-mag"
                className="font-display text-2xl font-bold tabular-nums text-white mt-0.5"
              >
                {effective.magSize}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-mono text-slate-400">Cooling</div>
              <div className="font-display text-2xl font-bold tabular-nums text-cyan-300 mt-0.5">
                {Math.round(effective.coolingRate * 100)}%
              </div>
            </div>
          </div>
        </section>

        {/* Right: Selector Controls */}
        <section className="lg:col-span-5 space-y-6">
          {/* Weapon Chassis */}
          <div>
            <h2 className="text-xs font-medium text-slate-400 mb-2.5">Weapon Chassis</h2>
            <div className="space-y-2">
              {WEAPON_ORDER.map((id) => {
                const w = WEAPON_CATALOG[id];
                const active = loadout.primaryWeapon === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectWeapon(id)}
                    className={`w-full text-left rounded-xl p-3.5 border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/14 border-cyan-400 text-white'
                        : 'bg-[#0e1520] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div>
                      <div className="font-display text-base font-semibold">{w.name}</div>
                      <div className="text-xs text-slate-400">{w.role}</div>
                    </div>
                    <div className="font-mono text-xs tabular-nums text-cyan-300">
                      {w.damage} DMG
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Attachments (Max 2) */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-xs font-medium text-slate-400">Attachments (pick up to 2)</h2>
              <span className="font-mono text-xs text-slate-500">
                {loadout.attachments.length}/2 equipped
              </span>
            </div>
            <div className="space-y-2">
              {ATTACHMENT_ORDER.map((id) => {
                const mod = ATTACHMENTS[id];
                const equipped = loadout.attachments.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleAttachment(id)}
                    className={`w-full text-left rounded-xl p-3.5 border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      equipped
                        ? 'bg-emerald-500/12 border-emerald-400/70 text-white'
                        : 'bg-[#0e1520] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold">{mod.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{mod.summary}</div>
                    </div>
                    {equipped ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Beam Color */}
          <div>
            <h2 className="text-xs font-medium text-slate-400 mb-2.5">Laser Beam Color</h2>
            <div className="grid grid-cols-3 gap-2">
              {COLOR_ORDER.map((id) => {
                const c = BEAM_COLORS[id];
                const active = loadout.beamColor === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectColor(id)}
                    className={`min-h-[46px] rounded-xl border px-2 flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/10 border-white/60 text-white'
                        : 'bg-[#0e1520] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span className="truncate">{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <Link
              href={`/play?thermal=${loadout.thermalProfile}`}
              className="flex-1 min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              Enter Arena With Loadout
            </Link>
            <button
              type="button"
              onClick={() => persist(DEFAULT_LOADOUT)}
              aria-label="Reset loadout to default"
              className="min-h-[48px] min-w-[48px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
