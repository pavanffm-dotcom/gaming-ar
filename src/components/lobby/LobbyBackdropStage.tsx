'use client';

import { useEffect, useRef } from 'react';
import Image from 'next/image';
import operatorWide from '@/src/assets/images/lobby_operator_hero_wide_1797780654931.jpg';
import operatorMobile from '@/src/assets/images/lobby_operator_hero_mobile_1797780656426.jpg';

/**
 * Photorealistic grounded 3D tactical operator lobby backdrop with subtle
 * GPU-composited pointer parallax and calm atmospheric breathing motion.
 * Automatically switches between the 16:9 coastal outpost wide render and
 * the matching 9:16 vertical phone render so the operator is always framed
 * and planted flush on the gravel horizon.
 */
export default function LobbyBackdropStage() {
  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = layerRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.style.transform = 'scale(1.03)';
      return;
    }

    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let rafId = 0;
    const startTs = performance.now();

    const onPointerMove = (e: PointerEvent) => {
      const nx = e.clientX / Math.max(1, window.innerWidth) - 0.5;
      const ny = e.clientY / Math.max(1, window.innerHeight) - 0.5;
      targetX = nx * 2;
      targetY = ny * 2;
    };

    const onPointerLeave = () => {
      targetX = 0;
      targetY = 0;
    };

    const tick = (ts: number) => {
      curX += (targetX - curX) * 0.06;
      curY += (targetY - curY) * 0.06;
      const elapsed = (ts - startTs) / 1000;
      const breathScale = 1.018 + Math.sin(elapsed * 0.85) * 0.004;
      const tx = -curX * 8;
      const ty = -curY * 5;
      const ry = curX * 1.1;
      const rx = -curY * 0.7;
      el.style.transform = `perspective(1200px) translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${breathScale.toFixed(4)})`;
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
    };
  }, []);

  return (
    <div
      data-testid="lobby-operator-stage"
      className="fixed inset-0 z-0 overflow-hidden bg-[#2c3842] pointer-events-none"
    >
      <div
        ref={layerRef}
        className="absolute -inset-2 will-change-transform"
        style={{ transform: 'scale(1.018)' }}
      >
        {/* Desktop & Landscape Mobile 16:9 Render */}
        <Image
          src={operatorWide}
          alt="Tactical operator standing on a misty coastal mountain gravel outpost"
          fill
          priority
          sizes="(min-width: 640px) 100vw, 1px"
          referrerPolicy="no-referrer"
          className="hidden sm:block object-cover object-[50%_46%]"
        />
        {/* Portrait Mobile 9:16 Render */}
        <Image
          src={operatorMobile}
          alt="Tactical operator standing on a misty coastal mountain gravel outpost"
          fill
          priority
          sizes="(max-width: 639px) 100vw, 1px"
          referrerPolicy="no-referrer"
          className="block sm:hidden object-cover object-[50%_38%]"
        />
      </div>

      {/* Subtle perimeter edge shading so white & gold lobby chrome reads effortlessly */}
      <div className="fixed inset-0 pointer-events-none bg-gradient-to-b from-[#17202a]/32 via-transparent to-[#10161d]/42" />
    </div>
  );
}
