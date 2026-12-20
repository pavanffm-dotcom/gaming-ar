'use client';

import { useState } from 'react';
import { AlertCircle, Check, Copy, ExternalLink, RefreshCw, X } from 'lucide-react';
import { useFirebaseAuth } from '@/src/components/providers/FirebaseProvider';

export default function AuthBanner() {
  const {
    authError,
    authErrorCode,
    authBusy,
    isEmbeddedPreview,
    signInWithGoogle,
    signInWithGoogleRedirect,
    clearAuthError,
  } = useFirebaseAuth();
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!authError) return null;

  const handleCopyUrl = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      role="alert"
      data-testid="auth-error-banner"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-1.5rem)] max-w-lg rounded-xl bg-[#1b1216]/96 border border-rose-400/55 shadow-2xl px-3.5 py-3 text-slate-100"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-rose-200">
              Google Sign-In Issue
            </span>
            {authErrorCode && authErrorCode !== 'auth/unknown' && (
              <span className="font-mono text-[10px] text-rose-300/80">{authErrorCode}</span>
            )}
          </div>
          <p className="text-xs text-slate-200 leading-relaxed mt-0.5">{authError}</p>
          {isEmbeddedPreview && (
            <p className="text-[11px] text-amber-200 mt-1">
              You are in an embedded preview — open this URL directly in Chrome or Safari for reliable Google Sign-In.
            </p>
          )}
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void signInWithGoogle()}
              className="min-h-[30px] px-2.5 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-950 font-display text-[11px] font-bold uppercase tracking-wide inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${authBusy ? 'animate-spin' : ''}`} />
              Retry Popup
            </button>
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void signInWithGoogleRedirect()}
              className="min-h-[30px] px-2.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-[11px] font-semibold text-cyan-100 inline-flex items-center gap-1 cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" />
              Full-Page Sign-In
            </button>
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="min-h-[30px] px-2.5 rounded-lg bg-white/10 hover:bg-white/18 text-[11px] text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedUrl ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copiedUrl ? 'Link Copied' : 'Copy Link'}
            </button>
            <button
              type="button"
              onClick={clearAuthError}
              className="min-h-[30px] px-2.5 rounded-lg bg-white/10 hover:bg-white/18 text-[11px] text-slate-200 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={clearAuthError}
          aria-label="Close sign-in error"
          className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
