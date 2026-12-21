'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowLeft, Check, Crosshair, Palette, Play, RotateCcw, Wrench } from 'lucide-react';
import FullscreenButton from '@/src/components/ui/FullscreenButton';
import { useFirebaseAuth } from '@/src/components/providers/FirebaseProvider';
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
    <div className="w-full h-full flex items-center justify-center text-xs font-mono text-slate-400">
      Loading 3D...
    </div>
  ),
});

const COLOR_ORDER: BeamColorId[] = ['cyan', 'green', 'crimson'];

type ArmoryTab = 'guns' | 'mods' | 'beam';

const MOD_SHORT: Record<AttachmentId, { title: string; stat: string }> = {
  overcharged_barrel: { title: 'Barrel', stat: '+25% DMG' },
  cooling_vent: { title: 'Vent', stat: '+45% COOL' },
  extended_cap: { title: 'Ext Mag', stat: '+50% MAG' },
};

export default function GunsmithPage() {
  const { updateCloudProfile } = useFirebaseAuth();
  const [loadout, setLoadout] = useState<LoadoutConfig>(DEFAULT_LOADOUT);
  const [tab, setTab] = useState<ArmoryTab>('guns');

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
  };

  const selectWeapon = (id: WeaponId) => {
    persist({ ...loadout, primaryWeapon: id });
    void updateCloudProfile({ primaryWeapon: id });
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
    void updateCloudProfile({ beamColor: id });
  };

  const effective = computeEffectiveWeapon(loadout.primaryWeapon, loadout.attachments);

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#0a0f16] text-white flex flex-col select-none">
      {/* Slim Game Top Bar */}
      <header
        className="h-11 sm:h-12 px-2.5 sm:px-4 bg-[#111824] border-b border-white/12 flex items-center justify-between gap-2 shrink-0"
        style={{
          paddingLeft: 'max(0.625rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.625rem, env(safe-area-inset-right))',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href="/"
            className="h-8 px-2.5 rounded-sm bg-white/10 hover:bg-white/18 text-xs font-display font-bold uppercase tracking-wider flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Lobby
          </Link>
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-display text-sm sm:text-base font-extrabold uppercase tracking-wide truncate">
              {effective.name}
            </span>
            <span className="hidden sm:inline font-mono text-[10px] font-bold tracking-wider uppercase text-amber-300/90 whitespace-nowrap shrink-0">
              {effective.optic.magnificationLabel} · {effective.optic.label}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => persist(DEFAULT_LOADOUT)}
            aria-label="Reset loadout"
            className="h-8 w-8 rounded-sm bg-white/8 hover:bg-white/15 border border-white/15 flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <FullscreenButton
            compact
            className="!rounded-sm !min-h-[32px] !min-w-[32px] !bg-white/8 hover:!bg-white/15 !border-white/15 !text-white"
          />
          <Link
            href={`/play?thermal=${loadout.thermalProfile}`}
            className="h-8 px-3.5 rounded-sm bg-[#F2B705] hover:bg-[#FFC928] text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Play className="w-3 h-3 fill-current" />
            Deploy
          </Link>
        </div>
      </header>

      {/* Zero-Scroll Fullscreen Armory Body: Side-by-Side on Landscape/Desktop, Tight Stack on Portrait */}
      <main
        className="flex-1 min-h-0 w-full flex flex-col sm:flex-row overflow-hidden"
        style={{
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        {/* 3D Blaster Turntable Stage */}
        <section className="relative flex-1 min-h-0 bg-[radial-gradient(circle_at_center,#172436_0%,#090e15_75%)] flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 relative">
            <GunPreviewCanvas
              weaponId={loadout.primaryWeapon}
              beamColor={loadout.beamColor}
              attachments={loadout.attachments}
              compact
            />
          </div>

          {/* Crisp Numeric Spec Strip pinned to bottom of stage */}
          <div className="grid grid-cols-4 border-t border-white/10 bg-[#0d141f]/90 divide-x divide-white/10 shrink-0">
            <div className="py-1.5 sm:py-2 px-2 text-center">
              <div className="font-mono text-[9px] uppercase text-slate-400">DMG</div>
              <div
                data-testid="stat-damage"
                className="font-display text-base sm:text-lg font-extrabold tabular-nums text-[#F2B705] leading-tight"
              >
                {effective.damage}
              </div>
            </div>
            <div className="py-1.5 sm:py-2 px-2 text-center">
              <div className="font-mono text-[9px] uppercase text-slate-400">RATE</div>
              <div className="font-display text-base sm:text-lg font-extrabold tabular-nums text-white leading-tight">
                {effective.fireRate.toFixed(1)}
              </div>
            </div>
            <div className="py-1.5 sm:py-2 px-2 text-center">
              <div className="font-mono text-[9px] uppercase text-slate-400">MAG</div>
              <div
                data-testid="stat-mag"
                className="font-display text-base sm:text-lg font-extrabold tabular-nums text-white leading-tight"
              >
                {effective.magSize}
              </div>
            </div>
            <div className="py-1.5 sm:py-2 px-2 text-center">
              <div className="font-mono text-[9px] uppercase text-slate-400">COOL</div>
              <div className="font-display text-base sm:text-lg font-extrabold tabular-nums text-cyan-300 leading-tight">
                {Math.round(effective.coolingRate * 100)}%
              </div>
            </div>
          </div>
        </section>

        {/* Compact Right/Bottom Game Control Panel (3 Tabs — ZERO Scroll) */}
        <aside className="sm:w-[270px] lg:w-[320px] shrink-0 bg-[#101722] border-t sm:border-t-0 sm:border-l border-white/12 flex flex-col p-2.5 sm:p-3 gap-2.5">
          {/* 3-Tab Segmented Switch */}
          <div className="grid grid-cols-3 gap-1 bg-[#080d14] p-1 rounded-md shrink-0">
            {(
              [
                { id: 'guns', label: 'Guns', Icon: Crosshair },
                { id: 'mods', label: `Mods ${loadout.attachments.length}/2`, Icon: Wrench },
                { id: 'beam', label: 'Beam', Icon: Palette },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`armory-tab-${id}`}
                  onClick={() => setTab(id)}
                  className={`h-8 rounded-sm font-display text-[11px] font-bold uppercase tracking-wide flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                    active ? 'bg-[#F2B705] text-slate-950' : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              );
            })}
          </div>

          {/* Tab Panel Content */}
          {tab === 'guns' && (
            <div className="grid grid-cols-5 sm:grid-cols-2 gap-1.5 flex-1 content-start">
              {WEAPON_ORDER.map((id) => {
                const w = WEAPON_CATALOG[id];
                const active = loadout.primaryWeapon === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectWeapon(id)}
                    className={`rounded-md py-2 px-1.5 sm:px-3 border text-center sm:text-left sm:flex sm:items-center sm:justify-between cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#F2B705]/20 border-[#F2B705] text-white'
                        : 'bg-white/[0.04] border-white/12 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <span className="block font-display text-[11px] sm:text-sm font-bold truncate">
                      {w.shortName}
                    </span>
                    <span className="block font-mono text-[10px] sm:text-xs font-bold text-[#F2B705] tabular-nums">
                      {w.damage}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'mods' && (
            <div className="grid grid-cols-3 sm:grid-cols-1 gap-1.5 flex-1 content-start">
              {ATTACHMENT_ORDER.map((id) => {
                const mod = ATTACHMENTS[id];
                const short = MOD_SHORT[id];
                const equipped = loadout.attachments.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`mod-btn-${id}`}
                    aria-label={mod.name}
                    onClick={() => toggleAttachment(id)}
                    className={`rounded-md py-2.5 px-2.5 border text-left flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 cursor-pointer transition-colors ${
                      equipped
                        ? 'bg-emerald-500/18 border-emerald-400 text-white'
                        : 'bg-white/[0.04] border-white/12 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-display text-xs sm:text-sm font-bold uppercase truncate">
                        {short.title}
                      </div>
                      <div className="font-mono text-[10px] text-cyan-300 tabular-nums">
                        {short.stat}
                      </div>
                    </div>
                    {equipped && <Check className="w-4 h-4 text-emerald-400 shrink-0 hidden sm:block" />}
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'beam' && (
            <div className="grid grid-cols-3 sm:grid-cols-1 gap-1.5 flex-1 content-start">
              {COLOR_ORDER.map((id) => {
                const c = BEAM_COLORS[id];
                const active = loadout.beamColor === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectColor(id)}
                    className={`h-12 sm:h-11 rounded-md border px-3 flex items-center justify-center sm:justify-start gap-2.5 text-xs sm:text-sm font-display font-bold uppercase tracking-wide cursor-pointer transition-colors ${
                      active
                        ? 'bg-white/12 border-[#F2B705] text-white'
                        : 'bg-white/[0.04] border-white/12 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full shrink-0 border border-white/30"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span className="truncate">{id.toUpperCase()}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Bottom Equip / Back CTA inside dock */}
          <div className="grid grid-cols-2 gap-1.5 shrink-0 pt-1">
            <Link
              href="/"
              className="h-9 rounded-md bg-white/10 hover:bg-white/18 border border-white/20 font-display text-xs font-bold uppercase tracking-wider flex items-center justify-center"
            >
              Equip &amp; Back
            </Link>
            <Link
              href={`/play?thermal=${loadout.thermalProfile}`}
              className="h-9 rounded-md bg-[#F2B705] hover:bg-[#FFC928] text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1"
            >
              <Play className="w-3 h-3 fill-current" />
              Play Now
            </Link>
          </div>
        </aside>
      </main>
    </div>
  );
}
