'use client';

import { Suspense } from 'react';
import dynamic from 'next/dynamic';

const ArenaCanvas = dynamic(() => import('@/src/components/ar/ArenaCanvas'), {
  ssr: false,
  loading: () => (
    <div className="w-screen h-[100dvh] bg-[#090d12] flex items-center justify-center text-slate-300 font-mono text-sm">
      Initializing AR Arena...
    </div>
  ),
});

export default function PlayPage() {
  return (
    <main className="w-screen h-[100dvh] overflow-hidden bg-[#090d12]">
      <Suspense
        fallback={
          <div className="w-screen h-[100dvh] bg-[#090d12] flex items-center justify-center text-slate-300 font-mono text-sm">
            Loading Match...
          </div>
        }
      >
        <ArenaCanvas />
      </Suspense>
    </main>
  );
}
