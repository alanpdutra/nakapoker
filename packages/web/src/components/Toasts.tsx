import { AnimatePresence, motion } from 'framer-motion';
import { useRoom } from '../lib/room';
import { cx } from './ui';

export function Toasts() {
  const { toasts, dismissToast } = useRoom();

  const tones = {
    info: 'border-felt-600 bg-felt-800 text-ink-100',
    success: 'border-good/40 bg-good/15 text-good',
    warn: 'border-warn/40 bg-warn/15 text-warn',
    error: 'border-bad/40 bg-bad/15 text-bad',
  };
  const icons = { info: 'ℹ', success: '✓', warn: '⚠', error: '✕' };

  return (
    <div className="no-print pointer-events-none fixed right-4 bottom-4 z-60 flex w-full max-w-sm flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.button
            key={t.id}
            layout
            type="button"
            onClick={() => dismissToast(t.id)}
            initial={{ opacity: 0, x: 40, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.95 }}
            className={cx(
              'pointer-events-auto flex items-start gap-2.5 rounded-xl border px-4 py-3',
              'text-left text-sm shadow-xl backdrop-blur-sm',
              tones[t.level],
            )}
          >
            <span className="mt-0.5 shrink-0 font-bold">{icons[t.level]}</span>
            <span className="flex-1">{t.message}</span>
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}
