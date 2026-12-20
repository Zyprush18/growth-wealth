'use client';

import { useEffect, useRef } from 'react';
import { formatRupiah } from '@/lib/api';
import { motionTokens } from '@/lib/motion/tokens';
import { usePrefersReducedMotion } from '@/lib/motion/usePrefersReducedMotion';

/**
 * Odometer saldo (docs/design.md §AnimatedBalance).
 * GSAP dynamically imported; reduced motion renders final text only.
 */
export function AnimatedBalance({ value, className = '', duration = motionTokens.balance }: { value: number; className?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<number | null>(null);
  const reduced = usePrefersReducedMotion();
  const text = formatRupiah(value);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const prevVal = prev.current;
    prev.current = value;
    const cols = Array.from(el.querySelectorAll<HTMLElement>('[data-digit]'));
    if (reduced) return;
    let killed = false;
    import('gsap').then(({ default: gsap }) => {
      if (killed) return;
      if (prevVal === null) {
        // mount: roll from 0
        cols.forEach((col, i) => {
          const digit = Number(col.dataset.digit);
          const posFromRight = cols.length - 1 - i;
          gsap.fromTo(
            col,
            { yPercent: 0 },
            { yPercent: -digit * 10, duration: duration + motionTokens.digitStep * posFromRight, ease: 'expo.out' },
          );
        });
        return;
      }
      if (value > prevVal) {
        const oldText = formatRupiah(prevVal);
        cols.forEach((col, i) => {
          const digit = Number(col.dataset.digit);
          const oldChar = oldText[i];
          const oldDigit = oldChar && /\d/.test(oldChar) ? Number(oldChar) : null;
          if (oldDigit === digit) return;
          const posFromRight = cols.length - 1 - i;
          gsap.fromTo(
            col,
            { yPercent: -(oldDigit ?? 0) * 10 },
            { yPercent: -digit * 10, duration: motionTokens.balance + motionTokens.digitStep * posFromRight, ease: 'expo.out' },
          );
        });
      } else if (value < prevVal) {
        cols.forEach((col) => gsap.set(col, { yPercent: -Number(col.dataset.digit) * 10 }));
        gsap.fromTo(el, { opacity: 0.35 }, { opacity: 1, duration: motionTokens.balanceDown, ease: 'expo.out' });
      }
    });
    return () => {
      killed = true;
    };
  }, [value, reduced, duration]);

  if (reduced) {
    return (
      <span className={`money inline-block ${className}`} aria-label={text}>
        {text}
      </span>
    );
  }

  const chars = Array.from(text);
  return (
    <span ref={ref} className={`money inline-flex items-baseline leading-none ${className}`} aria-label={text}>
      <span aria-hidden="true" className="inline-flex items-baseline">
        {chars.map((ch, i) =>
          /\d/.test(ch) ? (
            <span key={i} aria-hidden="true" className="inline-block overflow-hidden" style={{ height: '1em', lineHeight: 1 }}>
              <span
                data-digit={ch}
                className="flex flex-col"
                style={{ transform: `translateY(-${Number(ch) * 10}%)`, transition: reduced ? 'none' : undefined }}
              >
                {Array.from('0123456789').map((d) => (
                  <span key={d} style={{ height: '1em', lineHeight: 1 }}>
                    {d}
                  </span>
                ))}
              </span>
            </span>
          ) : (
            <span key={i} aria-hidden="true">
              {ch === ' ' ? '\u00A0' : ch}
            </span>
          ),
        )}
      </span>
    </span>
  );
}
