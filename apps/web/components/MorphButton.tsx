'use client';

import { motion, AnimatePresence } from 'motion/react';
import { motionTokens } from '@/lib/motion/tokens';

type State = 'idle' | 'loading' | 'success';

export function MorphButton({
  state,
  label = 'Simpan',
  className = '',
  disabled,
}: {
  state: State;
  label?: string;
  className?: string;
  disabled?: boolean;
}) {
  const width = state === 'loading' ? 56 : state === 'success' ? 128 : undefined;
  return (
    <motion.button
      type="submit"
      layout
      disabled={disabled || state !== 'idle'}
      className={`btn btn-primary relative overflow-hidden ${className}`}
      style={width ? { width } : undefined}
      whileTap={state === 'idle' ? { scale: 0.97 } : undefined}
      transition={motionTokens.springPress}
      aria-live="polite"
    >
      <AnimatePresence mode="wait" initial={false}>
        {state === 'idle' && (
          <motion.span key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: motionTokens.fast }}>
            {label}
          </motion.span>
        )}
        {state === 'loading' && (
          <motion.span
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="block h-5 w-5 rounded-full border-[1.5px] border-paper/30 border-t-paper"
            style={{ animation: 'spin 0.8s linear infinite' }}
            aria-label="Menyimpan"
          />
        )}
        {state === 'success' && (
          <motion.span key="success" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-2">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <motion.path d="M4 12l5 5L20 6" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.4, ease: 'easeOut' }} />
            </svg>
            Tersimpan
          </motion.span>
        )}
      </AnimatePresence>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </motion.button>
  );
}
