/** Cartas nao numericas: nao entram em nenhum calculo estatistico. */
export const SPECIAL_CARDS = ['?', 'cafe'] as const;
export type SpecialCard = (typeof SPECIAL_CARDS)[number];

export type CardValue = number | SpecialCard;

export interface Deck {
  id: string;
  label: string;
  /** Somente as cartas numericas, em ordem crescente. */
  values: number[];
  /** Cartas especiais oferecidas junto ao baralho. */
  specials: SpecialCard[];
}

export const DECKS: Record<string, Deck> = {
  fibonacci: {
    id: 'fibonacci',
    label: 'Fibonacci',
    values: [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89],
    specials: ['?', 'cafe'],
  },
  modified: {
    id: 'modified',
    label: 'Fibonacci modificado',
    values: [0, 0.5, 1, 2, 3, 5, 8, 13, 20, 40, 100],
    specials: ['?', 'cafe'],
  },
  tshirt: {
    id: 'tshirt',
    label: 'Camiseta (PP-GG)',
    // Mapeados para numeros para permitir estatistica; a UI exibe o rotulo.
    values: [1, 2, 3, 5, 8],
    specials: ['?', 'cafe'],
  },
  powers: {
    id: 'powers',
    label: 'Potencias de 2',
    values: [0, 1, 2, 4, 8, 16, 32, 64],
    specials: ['?', 'cafe'],
  },
};

export const TSHIRT_LABELS: Record<number, string> = {
  1: 'PP',
  2: 'P',
  3: 'M',
  5: 'G',
  8: 'GG',
};

export const DEFAULT_DECK_ID = 'fibonacci';

export function getDeck(deckId: string): Deck {
  return DECKS[deckId] ?? DECKS[DEFAULT_DECK_ID];
}

/** Rotulo exibido na carta. Para camiseta traduz o numero para PP..GG. */
export function cardLabel(deckId: string, value: CardValue): string {
  if (value === 'cafe') return '☕';
  if (value === '?') return '?';
  if (deckId === 'tshirt') return TSHIRT_LABELS[value] ?? String(value);
  return String(value);
}

export function isNumericCard(value: CardValue): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
