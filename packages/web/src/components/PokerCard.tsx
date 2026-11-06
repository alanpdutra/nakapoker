import { motion } from 'framer-motion';
import { cardLabel, type CardValue } from '@nalapoker/shared';
import { cx } from './ui';

export function PokerCard({
  deckId, value, selected, disabled, onSelect, size = 'md',
}: {
  deckId: string;
  value: CardValue;
  selected?: boolean;
  disabled?: boolean;
  onSelect?: (value: CardValue) => void;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = {
    sm: 'h-16 w-11 text-base',
    md: 'h-24 w-16 text-2xl',
    lg: 'h-28 w-20 text-3xl',
  };
  const label = cardLabel(deckId, value);

  return (
    <motion.button
      type="button"
      disabled={disabled}
      onClick={() => onSelect?.(value)}
      whileHover={disabled ? undefined : { y: -10 }}
      whileTap={disabled ? undefined : { scale: 0.96 }}
      animate={{ y: selected ? -14 : 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 26 }}
      className={cx(
        'relative grid shrink-0 place-items-center rounded-xl border-2 font-bold',
        'transition-colors duration-150 select-none',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft',
        sizes[size],
        selected
          ? 'border-accent bg-accent text-white shadow-xl shadow-accent/40'
          : 'border-felt-600 bg-felt-800 text-ink-100 hover:border-accent-soft',
        disabled && 'cursor-not-allowed opacity-40 hover:border-felt-600',
      )}
      aria-pressed={selected}
      aria-label={`Carta ${label}`}
    >
      <span className="absolute top-1 left-1.5 text-[9px] font-semibold opacity-50">{label}</span>
      <span>{label}</span>
      <span className="absolute right-1.5 bottom-1 rotate-180 text-[9px] font-semibold opacity-50">
        {label}
      </span>
    </motion.button>
  );
}

/** Carta virada: mostra que a pessoa votou sem revelar o valor. */
export function CardBack({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const sizes = { sm: 'h-16 w-11', md: 'h-20 w-14', lg: 'h-24 w-16' };
  return (
    <div
      className={cx(
        'grid place-items-center rounded-xl border-2 border-accent/50',
        'bg-linear-to-br from-accent/30 to-felt-800 shadow-lg',
        sizes[size],
      )}
      aria-label="Voto registrado"
    >
      <svg viewBox="0 0 24 24" className="size-6 text-accent-soft/70" fill="currentColor">
        <path d="M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 2.3L18.5 8 12 11.7 5.5 8 12 4.3Z" />
      </svg>
    </div>
  );
}

/** Slot vazio na mesa: a pessoa ainda nao votou. */
export function CardEmpty({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const sizes = { sm: 'h-16 w-11', md: 'h-20 w-14', lg: 'h-24 w-16' };
  return (
    <div
      className={cx(
        'rounded-xl border-2 border-dashed border-felt-700 bg-felt-900/40',
        sizes[size],
      )}
      aria-label="Aguardando voto"
    />
  );
}

/** Carta revelada, com animacao de virada. */
export function RevealedCard({
  deckId, value, tone = 'neutral', delay = 0, size = 'md',
}: {
  deckId: string;
  value: CardValue;
  tone?: 'neutral' | 'low' | 'high' | 'match';
  delay?: number;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = { sm: 'h-16 w-11 text-lg', md: 'h-20 w-14 text-2xl', lg: 'h-24 w-16 text-3xl' };
  const tones = {
    neutral: 'border-felt-600 bg-felt-800 text-ink-100',
    match: 'border-good bg-good/15 text-good',
    low: 'border-warn bg-warn/15 text-warn',
    high: 'border-bad bg-bad/15 text-bad',
  };

  return (
    <motion.div
      initial={{ rotateY: 180, opacity: 0 }}
      animate={{ rotateY: 0, opacity: 1 }}
      transition={{ delay, type: 'spring', stiffness: 260, damping: 20 }}
      className={cx(
        'grid place-items-center rounded-xl border-2 font-bold shadow-lg',
        sizes[size], tones[tone],
      )}
      style={{ transformStyle: 'preserve-3d' }}
    >
      {cardLabel(deckId, value)}
    </motion.div>
  );
}
