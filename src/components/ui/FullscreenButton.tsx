'use client';

import { useEffect, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

interface FullscreenButtonProps {
  compact?: boolean;
  className?: string;
}

type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void>;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void>;
};

export default function FullscreenButton({ compact = false, className = '' }: FullscreenButtonProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      const doc = document as FullscreenDoc;
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
      window.dispatchEvent(new Event('resize'));
      window.setTimeout(() => window.dispatchEvent(new Event('resize')), 120);
      window.setTimeout(() => window.dispatchEvent(new Event('resize')), 320);
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, []);

  const toggle = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setHint(null);
    const doc = document as FullscreenDoc;
    const root = document.documentElement as FullscreenEl;

    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } else if (root.requestFullscreen) {
        await root.requestFullscreen({ navigationUI: 'hide' });
      } else if (root.webkitRequestFullscreen) {
        await root.webkitRequestFullscreen();
      } else {
        setHint('Use browser fullscreen');
        window.setTimeout(() => setHint(null), 2200);
      }
    } catch {
      setHint('Fullscreen blocked');
      window.setTimeout(() => setHint(null), 2200);
    }
  };

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        tabIndex={-1}
        onClick={toggle}
        aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
        title={isFullscreen ? 'Exit fullscreen' : 'Play fullscreen'}
        className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
          compact
            ? 'min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] rounded-lg bg-[#090d12]/88 border border-white/15 hover:border-cyan-400/60 text-slate-200'
            : 'min-h-[40px] px-3.5 py-2 rounded-lg bg-white/8 hover:bg-white/14 border border-white/15 text-xs font-semibold text-slate-100'
        } ${className}`}
      >
        {isFullscreen ? (
          <Minimize2 className="w-4 h-4 text-cyan-300" />
        ) : (
          <Maximize2 className="w-4 h-4 text-cyan-300" />
        )}
        {!compact && <span>{isFullscreen ? 'Exit Full' : 'Fullscreen'}</span>}
      </button>
      {hint && (
        <span className="absolute top-full right-0 mt-1.5 px-2 py-1 rounded bg-[#0e1520] border border-white/15 text-[10px] font-mono text-amber-300 whitespace-nowrap z-50">
          {hint}
        </span>
      )}
    </div>
  );
}
