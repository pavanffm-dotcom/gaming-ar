'use client';

import { useState } from 'react';
import { Check, Smartphone, Thermometer, X } from 'lucide-react';
import { THERMAL_PROFILES, type ThermalProfileId } from '@/src/lib/engine/rules';

interface SafetyModalProps {
  open: boolean;
  onClose: () => void;
  thermalProfile: ThermalProfileId;
  onSelectThermal: (id: ThermalProfileId) => void;
}

const PROFILE_ORDER: ThermalProfileId[] = ['eco', 'balanced', 'hd', 'sim'];

export default function SafetyModal({
  open,
  onClose,
  thermalProfile,
  onSelectThermal,
}: SafetyModalProps) {
  const [gyroStatus, setGyroStatus] = useState<'idle' | 'granted' | 'denied' | 'unsupported'>('idle');

  if (!open) return null;

  const requestGyro = async () => {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      setGyroStatus('unsupported');
      return;
    }
    const devOri = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOri.requestPermission === 'function') {
      try {
        const res = await devOri.requestPermission();
        setGyroStatus(res === 'granted' ? 'granted' : 'denied');
      } catch {
        setGyroStatus('denied');
      }
    } else {
      setGyroStatus('granted');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-modal-title"
    >
      <div className="relative w-full max-w-[340px] sm:max-w-[380px] rounded-lg bg-[#101720] border border-white/20 p-3.5 text-slate-100 shadow-2xl space-y-3">
        {/* Compact Game Title Header */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/12">
          <div className="flex items-center gap-1.5">
            <Thermometer className="w-4 h-4 text-[#F2B705]" />
            <h2
              id="safety-modal-title"
              className="font-display text-base font-extrabold uppercase tracking-wider text-white"
            >
              Heat &amp; Display
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close heat settings"
            className="w-7 h-7 rounded-sm bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2x2 Compact Profile Buttons */}
        <div className="grid grid-cols-2 gap-2">
          {PROFILE_ORDER.map((id) => {
            const p = THERMAL_PROFILES[id];
            const active = thermalProfile === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`thermal-btn-${id}`}
                onClick={() => onSelectThermal(id)}
                className={`rounded-md py-2.5 px-3 border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F2B705]/20 border-[#F2B705] text-white'
                    : 'bg-white/[0.04] border-white/12 text-slate-300 hover:border-white/30'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-display text-sm font-bold uppercase tracking-wide">
                    {id.toUpperCase()}
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-[#F2B705]" />}
                </div>
                <div className="font-mono text-[10px] text-slate-300 mt-0.5 tabular-nums">
                  {p.shortLabel}
                </div>
              </button>
            );
          })}
        </div>

        {/* Single-Row Gyro Toggle */}
        <div className="flex items-center justify-between gap-2 rounded-md bg-white/[0.04] border border-white/12 px-3 py-2">
          <div className="flex items-center gap-1.5 text-xs font-display font-bold uppercase tracking-wide text-slate-200">
            <Smartphone className="w-3.5 h-3.5 text-cyan-300" />
            <span>Gyro</span>
          </div>
          <button
            type="button"
            onClick={requestGyro}
            className={`min-h-[32px] px-3 rounded-sm text-[11px] font-display font-bold uppercase tracking-wider cursor-pointer transition-colors flex items-center gap-1 ${
              gyroStatus === 'granted'
                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                : 'bg-white/12 hover:bg-white/20 text-white'
            }`}
          >
            {gyroStatus === 'granted' ? (
              <>
                <Check className="w-3 h-3" />
                On
              </>
            ) : gyroStatus === 'denied' ? (
              'Blocked'
            ) : gyroStatus === 'unsupported' ? (
              'Touch'
            ) : (
              'Enable'
            )}
          </button>
        </div>

        {/* Crisp Gold Confirm Button */}
        <button
          type="button"
          onClick={onClose}
          className="w-full h-10 rounded-md bg-[#F2B705] hover:bg-[#FFC928] text-slate-950 font-display text-sm font-extrabold uppercase tracking-wider cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  );
}
