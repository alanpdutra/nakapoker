import { type CardValue, type Deck, getDeck, isNumericCard } from './decks.js';

export type ConsensusOutcome =
  /** Todos votaram exatamente a mesma carta. */
  | 'unanimous'
  /** Votos em cartas vizinhas do baralho - divergencia irrelevante. */
  | 'near'
  /** Distancia >= 2 posicoes no baralho - precisa de discussao. */
  | 'diverged'
  /** Nenhum voto numerico (todos ?, cafe ou ninguem votou). */
  | 'inconclusive';

export interface VoteInput {
  participantId: string;
  participantName: string;
  value: CardValue;
  /** Milissegundos entre a abertura da rodada e o voto. */
  msToVote?: number;
}

export interface ConsensusResult {
  outcome: ConsensusOutcome;
  /** Distancia em posicoes do baralho entre a maior e a menor carta. 0 = unanime. */
  spread: number;
  /** 1 = consenso perfeito, 0 = extremos opostos do baralho. */
  agreementScore: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  median: number | null;
  /** Carta do baralho mais proxima da mediana - o valor sugerido ao Scrum Master. */
  suggested: number | null;
  /** Por que aquele valor foi sugerido. */
  suggestedReason: 'unanimidade' | 'maioria' | 'mediana' | null;
  numericVotes: VoteInput[];
  /** Quem votou '?' - precisa de contexto antes de estimar. */
  unsure: VoteInput[];
  /** Quem pediu pausa (cafe). */
  abstained: VoteInput[];
  /** Quem ainda nao votou (preenchido pelo servidor). */
  missing: string[];
  /** Destaques para a discussao - so preenchido quando outcome === 'diverged'. */
  spotlight: {
    lowest: VoteInput[];
    highest: VoteInput[];
  };
}

function deckIndex(deck: Deck, value: number): number {
  const exact = deck.values.indexOf(value);
  if (exact !== -1) return exact;
  // Valor fora do baralho (ex.: importado do Azure): usa a posicao mais proxima.
  let best = 0;
  let bestDist = Infinity;
  deck.values.forEach((v, i) => {
    const d = Math.abs(v - value);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

/** Carta do baralho mais proxima de um numero arbitrario. */
export function nearestCard(deckId: string, value: number): number {
  const deck = getDeck(deckId);
  return deck.values[deckIndex(deck, value)];
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Avalia uma rodada de votacao.
 *
 * A distancia e medida em POSICOES DO BARALHO, nao em valor absoluto: em
 * Fibonacci, 13 vs 21 e uma divergencia de um passo, enquanto 1 vs 5 sao tres
 * passos. Comparar valores absolutos faria a ferramenta ignorar exatamente as
 * discordancias que mais importam nos itens pequenos.
 */
export function evaluateConsensus(
  deckId: string,
  votes: VoteInput[],
  missing: string[] = [],
): ConsensusResult {
  const deck = getDeck(deckId);
  const numericVotes = votes.filter((v) => isNumericCard(v.value));
  const unsure = votes.filter((v) => v.value === '?');
  const abstained = votes.filter((v) => v.value === 'cafe');

  const base: ConsensusResult = {
    outcome: 'inconclusive',
    spread: 0,
    agreementScore: 0,
    min: null,
    max: null,
    mean: null,
    median: null,
    suggested: null,
    suggestedReason: null,
    numericVotes,
    unsure,
    abstained,
    missing,
    spotlight: { lowest: [], highest: [] },
  };

  if (numericVotes.length === 0) return base;

  const values = numericVotes.map((v) => v.value as number);
  const sorted = [...values].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const med = median(sorted);

  const spread = deckIndex(deck, max) - deckIndex(deck, min);
  const maxSpread = Math.max(1, deck.values.length - 1);
  const agreementScore = Math.max(0, 1 - spread / maxSpread);

  // Moda: carta mais votada. Empate = sem moda dominante.
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const hasDominantMode = ranked.length === 1 || (ranked.length > 1 && ranked[0][1] > ranked[1][1]);

  let outcome: ConsensusOutcome;
  let suggested: number;
  let suggestedReason: ConsensusResult['suggestedReason'];

  if (spread === 0) {
    outcome = 'unanimous';
    suggested = min;
    suggestedReason = 'unanimidade';
  } else {
    outcome = spread === 1 ? 'near' : 'diverged';
    if (hasDominantMode) {
      suggested = ranked[0][0];
      suggestedReason = 'maioria';
    } else {
      suggested = nearestCard(deckId, med);
      suggestedReason = 'mediana';
    }
  }

  const spotlight =
    outcome === 'diverged'
      ? {
          lowest: numericVotes.filter((v) => v.value === min),
          highest: numericVotes.filter((v) => v.value === max),
        }
      : { lowest: [], highest: [] };

  return {
    ...base,
    outcome,
    spread,
    agreementScore,
    min,
    max,
    mean,
    median: med,
    suggested,
    suggestedReason,
    spotlight,
  };
}

/**
 * Desvio de uma pessoa em relacao a mediana do time, em posicoes do baralho.
 * Positivo = tende a superestimar; negativo = tende a subestimar.
 */
export function voterBias(deckId: string, vote: number, teamMedian: number): number {
  const deck = getDeck(deckId);
  return deckIndex(deck, vote) - deckIndex(deck, nearestCard(deckId, teamMedian));
}
