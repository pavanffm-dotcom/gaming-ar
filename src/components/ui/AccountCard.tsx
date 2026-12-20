'use client';

import Image from 'next/image';
import { CheckCircle2, LogIn, LogOut, RefreshCw, Shield, Trophy } from 'lucide-react';
import { useFirebaseAuth } from '@/src/components/providers/FirebaseProvider';
import { getPlayerInitials } from '@/src/lib/squadSlots';

export default function AccountCard() {
  const { user, profile, authBusy, authError, signInWithGoogle, signOutUser } = useFirebaseAuth();

  if (!user) {
    return (
      <div
        data-testid="account-card-signed-out"
        className="rounded-xl bg-[#0b1119] border border-white/14 p-3.5 space-y-2.5"
      >
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Shield className="w-4 h-4 text-cyan-300 shrink-0" />
          <span>Sign in with Google to save stats and play online on 2+ phones.</span>
        </div>
        <button
          type="button"
          data-testid="account-card-signin-btn"
          disabled={authBusy}
          onClick={() => void signInWithGoogle()}
          className="w-full min-h-[42px] rounded-lg bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-950 font-display text-sm font-bold uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          {authBusy ? 'Connecting Google...' : 'Sign in with Google'}
        </button>
        {authError && (
          <p className="rounded-lg bg-rose-500/15 border border-rose-400/35 px-2.5 py-2 text-[11px] text-rose-200 leading-snug">
            {authError}
          </p>
        )}
      </div>
    );
  }

  const label = profile?.displayName || user.displayName || 'Agent';

  return (
    <div
      data-testid="account-card-signed-in"
      className="rounded-xl bg-[#0b1119] border border-emerald-400/35 p-3.5 space-y-3"
    >
      <div className="flex items-center gap-3">
        <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-cyan-500/20 border border-white/25 flex items-center justify-center shrink-0">
          {user.photoURL ? (
            <Image
              src={user.photoURL}
              alt={label}
              fill
              sizes="44px"
              referrerPolicy="no-referrer"
              className="object-cover"
            />
          ) : (
            <span className="font-display text-sm font-bold text-white">
              {getPlayerInitials(label)}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-sm font-bold text-white truncate">{label}</span>
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/35 font-mono text-[9px] font-bold uppercase text-emerald-300 shrink-0">
              <CheckCircle2 className="w-2.5 h-2.5" />
              Synced
            </span>
          </div>
          <div className="font-mono text-[10px] text-slate-400 truncate">
            {user.email || 'Google Account Connected'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1.5 text-center">
        <div className="rounded-lg bg-black/40 border border-white/10 py-1.5 px-1">
          <div className="font-mono text-xs font-bold text-white tabular-nums">
            {profile?.matchesPlayed ?? 0}
          </div>
          <div className="font-mono text-[9px] text-slate-400 uppercase">Matches</div>
        </div>
        <div className="rounded-lg bg-black/40 border border-white/10 py-1.5 px-1">
          <div className="font-mono text-xs font-bold text-amber-300 tabular-nums inline-flex items-center gap-0.5">
            <Trophy className="w-2.5 h-2.5" />
            {profile?.wins ?? 0}
          </div>
          <div className="font-mono text-[9px] text-slate-400 uppercase">Wins</div>
        </div>
        <div className="rounded-lg bg-black/40 border border-white/10 py-1.5 px-1">
          <div className="font-mono text-xs font-bold text-cyan-300 tabular-nums">
            {profile?.kills ?? 0}
          </div>
          <div className="font-mono text-[9px] text-slate-400 uppercase">Kills</div>
        </div>
        <div className="rounded-lg bg-black/40 border border-white/10 py-1.5 px-1">
          <div className="font-mono text-xs font-bold text-emerald-300 tabular-nums">
            {profile?.bestScore ?? 0}
          </div>
          <div className="font-mono text-[9px] text-slate-400 uppercase">Best</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={authBusy}
          onClick={() => void signInWithGoogle()}
          className="min-h-[36px] rounded-lg bg-white/10 hover:bg-white/18 border border-white/18 text-[11px] font-display font-bold uppercase tracking-wide text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${authBusy ? 'animate-spin' : ''}`} />
          Switch Account
        </button>
        <button
          type="button"
          disabled={authBusy}
          onClick={() => void signOutUser()}
          className="min-h-[36px] rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-[11px] font-display font-bold uppercase tracking-wide text-rose-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3 h-3" />
          Sign Out
        </button>
      </div>
    </div>
  );
}
