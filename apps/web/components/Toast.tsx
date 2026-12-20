'use client';

import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { motionTokens } from '@/lib/motion/tokens';

export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 2400);
    return () => clearTimeout(t);
  }, [message, onDone]);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 md:bottom-8">
      <AnimatePresence>
        {message && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: motionTokens.base, ease: motionTokens.easeOut }}
            className="rounded-xl bg-ink px-4 py-3 text-sm text-paper"
          >
            {message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
