'use client';

import { useState } from 'react';
import { ShieldAlert, Thermometer, Smartphone, X, Check } from 'lucide-react';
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-modal-title"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[#10161f] border border-white/10 p-6 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <h2
              id="safety-modal-title"
              className="font-display text-xl font-semibold tracking-wide text-white"
            >
              Safety &amp; Calibration
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Choose a thermal-safe camera mode to keep Android and iOS devices cool.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close safety modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thermal / Battery Camera Profiles */}
        <section className="mt-5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-200 mb-3">
            <Thermometer className="w-4 h-4 text-cyan-400" />
            <span>Camera &amp; Heat Mode</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PROFILE_ORDER.map((id) => {
              const p = THERMAL_PROFILES[id];
              const active = thermalProfile === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectThermal(id)}
                  className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/12 border-cyan-400/70 text-white'
                      : 'bg-white/[0.02] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm">{p.label}</span>
                    <span className="font-mono text-xs tabular-nums text-cyan-300">
                      {p.shortLabel}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{p.description}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Gyroscope & iOS Permission */}
        <section className="mt-6 pt-5 border-t border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
              <Smartphone className="w-4 h-4 text-cyan-400" />
              <span>Motion Sensor Access</span>
            </div>
            <button
              type="button"
              onClick={requestGyro}
              className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/15 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
            >
              {gyroStatus === 'granted' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Ready
                </>
              ) : gyroStatus === 'denied' ? (
                'Permission Denied'
              ) : gyroStatus === 'unsupported' ? (
                'Use Touch/Mouse'
              ) : (
                'Enable Gyro'
              )}
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Desktop browsers automatically fall back to drag-to-aim and WASD or arrow keys. On iPhone
            Safari, grant motion permission here or right before starting your match.
          </p>
        </section>

        {/* Play Area Safety & HTTPS Note */}
        <section className="mt-6 pt-5 border-t border-white/10 space-y-2.5 text-xs leading-relaxed text-slate-400">
          <div className="flex items-center gap-2 text-sm font-medium text-amber-300">
            <ShieldAlert className="w-4 h-4" />
            <span>Physical Space &amp; Mobile HTTPS</span>
          </div>
          <p>
            Clear a 2m × 2m floor area before rotating 360° with the rear camera. Stay aware of stairs,
            traffic, and teammates nearby.
          </p>
          <p className="text-slate-300">
            Mobile cameras and gyroscopes require HTTPS. Deploy via Vercel, run{' '}
            <code className="font-mono text-cyan-300">next dev --experimental-https</code> on local
            Wi-Fi, or tunnel port 3000 with <code className="font-mono text-cyan-300">ngrok http 3000</code>.
          </p>
        </section>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
