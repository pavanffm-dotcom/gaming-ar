'use client';

import { Suspense } from 'react';
import dynamic from 'next/dynamic';

const ArenaCanvas = dynamic(() => import('@/src/components/ar/ArenaCanvas'), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 w-full h-full bg-[#090d12] flex items-center justify-center text-slate-300 font-mono text-sm">
      Initializing AR Arena...
    </div>
  ),
});

export default function PlayPage() {
  return (
    <main className="fixed inset-0 w-full h-full overflow-hidden bg-[#090d12]">
      <Suspense
        fallback={
          <div className="fixed inset-0 w-full h-full bg-[#090d12] flex items-center justify-center text-slate-300 font-mono text-sm">
            Loading Match...
          </div>
        }
      >
        <ArenaCanvas />
      </Suspense>
    </main>
  );
}
