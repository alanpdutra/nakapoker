import { motion } from 'framer-motion';
import { cardLabel, type ConsensusResult } from '@nalapoker/shared';
import { shortDuration } from '../lib/format';
import { Badge, cx } from './ui';

const OUTCOME = {
  unanimous: {
    label: 'Consenso total',
    tone: 'good' as const,
    border: 'border-good/40 bg-good/8',
    text: 'text-good',
    hint: 'Todo mundo na mesma carta. Pode fechar.',
  },
  near: {
    label: 'Quase consenso',
    tone: 'accent' as const,
    border: 'border-accent/40 bg-accent/8',
    text: 'text-accent-soft',
    hint: 'Cartas vizinhas no baralho. Vale fechar sem alongar a discussão.',
  },
  diverged: {
    label: 'Divergência',
    tone: 'bad' as const,
    border: 'border-bad/40 bg-bad/8',
    text: 'text-bad',
    hint: 'As pessoas abaixo estão nos extremos. Peça para elas explicarem o raciocínio.',
  },
  inconclusive: {
    label: 'Sem estimativa',
    tone: 'warn' as const,
    border: 'border-warn/40 bg-warn/8',
    text: 'text-warn',
    hint: 'Ninguém deu um número. Provavelmente falta contexto no item.',
  },
};

/**
 * O que apareceu na revelacao. Em caso de divergencia, nomeia explicitamente
 * quem votou nos extremos - e o gatilho da conversa, entao fica em destaque
 * permanente na mesa, nao numa animacao que passa.
 */
export function ResultPanel({
  deckId, consensus,
}: { deckId: string; consensus: ConsensusResult }) {
  const meta = OUTCOME[consensus.outcome];

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.35 }}
      className={cx('rounded-2xl border px-5 py-4', meta.border)}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h3 className={cx('text-base font-bold', meta.text)}>{meta.label}</h3>
          {consensus.outcome !== 'inconclusive' && (
            <Badge tone={meta.tone}>
              distância {consensus.spread} {consensus.spread === 1 ? 'carta' : 'cartas'}
            </Badge>
          )}
        </div>

        {consensus.suggested !== null && (
          <div className="text-right">
            <span className="block text-[11px] text-ink-500">
              sugerido pela {consensus.suggestedReason}
            </span>
            <span className={cx('text-2xl font-bold tabular-nums', meta.text)}>
              {cardLabel(deckId, consensus.suggested)}
            </span>
          </div>
        )}
      </div>

      <p className="mt-1.5 text-xs text-ink-300">{meta.hint}</p>

      {/* Destaque das pessoas nos extremos */}
      {consensus.outcome === 'diverged' && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <SpotlightGroup
            title="Estimou mais baixo"
            value={cardLabel(deckId, consensus.min!)}
            people={consensus.spotlight.lowest}
            tone="warn"
          />
          <SpotlightGroup
            title="Estimou mais alto"
            value={cardLabel(deckId, consensus.max!)}
            people={consensus.spotlight.highest}
            tone="bad"
          />
        </div>
      )}

      {(consensus.unsure.length > 0 || consensus.abstained.length > 0 || consensus.missing.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[11px] text-ink-500">
          {consensus.unsure.length > 0 && (
            <span>
              <strong className="text-warn">Sem clareza (?):</strong>{' '}
              {consensus.unsure.map((v) => v.participantName).join(', ')}
            </span>
          )}
          {consensus.abstained.length > 0 && (
            <span>
              <strong className="text-ink-300">Pediu pausa (☕):</strong>{' '}
              {consensus.abstained.map((v) => v.participantName).join(', ')}
            </span>
          )}
          {consensus.missing.length > 0 && (
            <span>
              <strong className="text-ink-300">Não votou:</strong> {consensus.missing.join(', ')}
            </span>
          )}
        </div>
      )}

      {/* Estatisticas da rodada */}
      {consensus.numericVotes.length > 0 && (
        <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-felt-700/60 pt-3 text-xs sm:grid-cols-4">
          <Metric label="Menor" value={cardLabel(deckId, consensus.min!)} />
          <Metric label="Maior" value={cardLabel(deckId, consensus.max!)} />
          <Metric label="Mediana" value={String(consensus.median)} />
          <Metric label="Média" value={consensus.mean!.toFixed(1).replace('.', ',')} />
        </dl>
      )}
    </motion.div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] tracking-wide text-ink-500 uppercase">{label}</dt>
      <dd className="font-semibold tabular-nums text-ink-100">{value}</dd>
    </div>
  );
}

function SpotlightGroup({
  title, value, people, tone,
}: {
  title: string;
  value: string;
  people: ConsensusResult['spotlight']['lowest'];
  tone: 'warn' | 'bad';
}) {
  if (people.length === 0) return null;
  const ring = tone === 'bad' ? 'border-bad/50' : 'border-warn/50';
  const text = tone === 'bad' ? 'text-bad' : 'text-warn';

  return (
    <div className={cx('rounded-xl border bg-felt-900/60 px-4 py-3', ring, 'animate-pulse-ring')}>
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] font-medium tracking-wide text-ink-500 uppercase">
          {title}
        </span>
        <span className={cx('text-lg font-bold', text)}>{value}</span>
      </div>
      <ul className="mt-1.5 space-y-1">
        {people.map((p) => (
          <li key={p.participantId} className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-medium text-ink-100">{p.participantName}</span>
            <span className="text-[11px] text-ink-500">{shortDuration(p.msToVote)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
