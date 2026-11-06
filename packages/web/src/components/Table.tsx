import { AnimatePresence, motion } from 'framer-motion';
import type { CardValue, Participant, Round } from '@nalapoker/shared';
import { shortDuration } from '../lib/format';
import { CardBack, CardEmpty, RevealedCard } from './PokerCard';
import { Avatar, Badge, cx } from './ui';

type Tone = 'neutral' | 'low' | 'high' | 'match';

/**
 * A mesa. Cada assento mostra a pessoa e o estado do voto dela: vazio,
 * virado ou revelado. Nos extremos de uma divergencia o assento fica marcado,
 * para o time saber de imediato com quem conversar.
 */
export function Table({
  deckId, participants, round, meId,
}: {
  deckId: string;
  participants: Participant[];
  round: Round | null;
  meId: string | null;
}) {
  const seats = participants.filter((p) => p.role !== 'observer');
  const revealed = round?.status === 'revealed';
  const consensus = round?.consensus ?? null;

  const voteBy = new Map<string, { value: CardValue; msToVote: number }>(
    (round?.votes ?? []).map((v) => [v.participantId, { value: v.value, msToVote: v.msToVote }]),
  );

  function toneFor(participantId: string): Tone {
    if (!consensus) return 'neutral';
    if (consensus.outcome === 'unanimous') return 'match';
    if (consensus.outcome !== 'diverged') return 'neutral';
    if (consensus.spotlight.lowest.some((v) => v.participantId === participantId)) return 'low';
    if (consensus.spotlight.highest.some((v) => v.participantId === participantId)) return 'high';
    return 'neutral';
  }

  if (seats.length === 0) {
    return (
      <div className="grid place-items-center rounded-3xl border border-dashed border-felt-700 py-16 text-sm text-ink-500">
        Aguardando o time entrar na sala…
      </div>
    );
  }

  return (
    <div
      className={cx(
        'rounded-3xl border border-felt-700 px-6 py-8',
        'bg-[radial-gradient(ellipse_70%_80%_at_50%_50%,rgba(99,102,241,0.07),transparent_70%)]',
      )}
    >
      <div className="flex flex-wrap items-start justify-center gap-x-5 gap-y-7">
        {seats.map((p, i) => {
          const vote = voteBy.get(p.id);
          const hasVoted = round?.votedParticipantIds.includes(p.id) ?? false;
          const tone = toneFor(p.id);
          const spotlighted = tone === 'low' || tone === 'high';

          return (
            <motion.div
              key={p.id}
              layout
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              className={cx(
                'flex w-24 flex-col items-center gap-2 rounded-2xl px-1.5 py-2.5 transition-colors',
                spotlighted && (tone === 'high' ? 'bg-bad/10' : 'bg-warn/10'),
                spotlighted && 'ring-1',
                tone === 'high' && 'ring-bad/40',
                tone === 'low' && 'ring-warn/40',
              )}
            >
              <div className="h-24 grid place-items-center">
                <AnimatePresence mode="wait">
                  {revealed && vote ? (
                    <RevealedCard
                      key="revealed"
                      deckId={deckId}
                      value={vote.value}
                      tone={tone}
                      delay={i * 0.07}
                    />
                  ) : hasVoted ? (
                    <motion.div
                      key="back"
                      initial={{ scale: 0.6, opacity: 0, rotate: -12 }}
                      animate={{ scale: 1, opacity: 1, rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                    >
                      <CardBack />
                    </motion.div>
                  ) : (
                    <CardEmpty key="empty" />
                  )}
                </AnimatePresence>
              </div>

              <Avatar name={p.name} color={p.avatarColor} dimmed={!p.connected} />

              <div className="w-full text-center">
                <p
                  className={cx(
                    'truncate text-xs font-medium',
                    p.connected ? 'text-ink-100' : 'text-ink-500 line-through',
                    p.id === meId && 'text-accent-soft',
                  )}
                  title={p.name}
                >
                  {p.name}
                </p>
                {p.role === 'scrum_master' && (
                  <Badge tone="accent" className="mt-1">SM</Badge>
                )}
                {revealed && vote && (
                  <p className="mt-0.5 text-[10px] text-ink-500">
                    {shortDuration(vote.msToVote)}
                  </p>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
