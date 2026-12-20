'use client';

import { Suspense } from 'react';
import SquadLobby from '@/src/components/lobby/SquadLobby';

export default function SquadPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-[#070b10] flex items-center justify-center text-slate-300 font-mono text-sm">
          Loading Squad Lobby...
        </div>
      }
    >
      <SquadLobby />
    </Suspense>
  );
}
