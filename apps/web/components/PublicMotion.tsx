'use client';

import { useEffect, useRef } from 'react';
import { usePrefersReducedMotion } from '@/lib/motion/usePrefersReducedMotion';

/**
 * Public pages only: Lenis smooth scroll synced with GSAP ScrollTrigger reveal.
 * Dashboard never imports this component.
 */
export function PublicMotion({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (reduced) return;
    const el = root.current;
    if (!el) return;
    let cleanup = () => {};
    let cancelled = false;
    Promise.all([import('lenis'), import('gsap'), import('gsap/ScrollTrigger')]).then(([{ default: Lenis }, { default: gsap }, { ScrollTrigger }]) => {
      if (cancelled) return;
      const gsapTrigger = ScrollTrigger;
      gsap.registerPlugin(gsapTrigger);
      const lenis = new Lenis({ duration: 1 });
      const onScroll = () => gsapTrigger.update();
      lenis.on('scroll', onScroll);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      const items = Array.from(el.querySelectorAll<HTMLElement>('[data-reveal]'));
      const triggers = items.map((item, i) =>
        gsap.fromTo(
          item,
          { opacity: 0, y: 28 },
          {
            opacity: 1,
            y: 0,
            duration: 0.65,
            delay: Math.min(i, 6) * 0.08,
            ease: 'expo.out',
            scrollTrigger: { trigger: item, start: 'top 85%', once: true },
          },
        ),
      );
      cleanup = () => {
        triggers.forEach((t) => t.scrollTrigger?.kill());
        triggers.forEach((t) => t.kill());
        gsap.ticker.remove(tick);
        lenis.off('scroll', onScroll);
        lenis.destroy();
      };
    });
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [reduced]);

  return <div ref={root}>{children}</div>;
}
