import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { cardLabel, type ConsensusResult } from '@nalapoker/shared';

/**
 * Aparece no momento da revelacao, para todos ao mesmo tempo.
 * Consenso ganha comemoracao; divergencia entra com um aviso curto e sai,
 * deixando o destaque das pessoas na mesa, onde a discussao acontece.
 */
export function RevealOverlay({
  deckId, consensus, onDone,
}: {
  deckId: string;
  consensus: ConsensusResult;
  onDone: () => void;
}) {
  const { outcome } = consensus;

  useEffect(() => {
    let cancelled = false;

    if (outcome === 'unanimous') {
      const shoot = (originX: number) => {
        confetti({
          particleCount: 70,
          spread: 75,
          startVelocity: 45,
          origin: { x: originX, y: 0.65 },
          colors: ['#6366f1', '#10b981', '#818cf8', '#eef4fb', '#f59e0b'],
          disableForReducedMotion: true,
        });
      };
      shoot(0.25);
      setTimeout(() => !cancelled && shoot(0.75), 180);
      setTimeout(() => !cancelled && shoot(0.5), 360);
    }

    const timer = setTimeout(onDone, outcome === 'unanimous' ? 3200 : 2400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      // O canvas do confetti fica fora da arvore do React: sem reset ele
      // sobrevive a troca de rota e congela se a aba perder o foco.
      confetti.reset();
    };
  }, [outcome, onDone]);

  const content = {
    unanimous: {
      emoji: '🎉',
      title: 'Consenso!',
      subtitle: `O time inteiro votou ${cardLabel(deckId, consensus.suggested ?? 0)}.`,
      ring: 'ring-good/40',
      text: 'text-good',
    },
    near: {
      emoji: '👍',
      title: 'Quase lá',
      subtitle: 'Cartas vizinhas — dá para fechar sem discussão longa.',
      ring: 'ring-accent/40',
      text: 'text-accent-soft',
    },
    diverged: {
      emoji: '💬',
      title: 'Divergência',
      subtitle: 'Vamos ouvir os extremos antes de estimar de novo.',
      ring: 'ring-bad/40',
      text: 'text-bad',
    },
    inconclusive: {
      emoji: '🤔',
      title: 'Sem estimativa',
      subtitle: 'Ninguém deu um número — falta contexto para estimar.',
      ring: 'ring-warn/40',
      text: 'text-warn',
    },
  }[outcome];

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-felt-950/60 backdrop-blur-[3px]"
      >
        <motion.div
          initial={{ scale: 0.7, y: 30, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 22 }}
          className={`rounded-3xl border border-felt-700 bg-felt-900/95 px-12 py-9 text-center shadow-2xl ring-8 ${content.ring}`}
        >
          <motion.div
            className="text-6xl"
            animate={outcome === 'unanimous' ? { rotate: [0, -12, 12, -8, 0] } : {}}
            transition={{ duration: 0.7, delay: 0.15 }}
          >
            {content.emoji}
          </motion.div>
          <h2 className={`mt-3 text-3xl font-bold ${content.text}`}>{content.title}</h2>
          <p className="mt-1.5 text-sm text-ink-300">{content.subtitle}</p>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
