import type { CardValue } from './decks.js';
import type { ConsensusResult } from './consensus.js';

export type Role = 'scrum_master' | 'voter' | 'observer';

export type SessionStatus = 'lobby' | 'running' | 'finished';

/** Ciclo de vida de uma rodada de votacao. */
export type RoundStatus = 'voting' | 'revealed' | 'closed';

export type ItemStatus = 'pending' | 'voting' | 'estimated' | 'skipped';

export interface Participant {
  id: string;
  sessionId: string;
  name: string;
  role: Role;
  connected: boolean;
  joinedAt: number;
  /** Soma dos intervalos em que esteve conectado, em ms. */
  totalPresenceMs: number;
  avatarColor: string;
}

/** Um work item do Azure DevOps trazido para a mesa. */
export interface PokerItem {
  id: string;
  sessionId: string;
  azureId: number | null;
  type: string;
  title: string;
  state: string;
  description: string | null;
  acceptanceCriteria: string | null;
  reproSteps: string | null;
  assignedTo: string | null;
  areaPath: string | null;
  iterationPath: string | null;
  priority: number | null;
  severity: string | null;
  tags: string[];
  effort: number | null;
  url: string | null;
  orderIndex: number;
  status: ItemStatus;
  /** Valor final gravado pelo Scrum Master ao encerrar o item. */
  finalEffort: number | null;
  /** Se o valor final ja foi persistido no Azure DevOps. */
  syncedToAzure: boolean;
  comments: ItemComment[];
}

export interface ItemComment {
  id: number;
  author: string;
  text: string;
  createdAt: string;
}

export interface Vote {
  participantId: string;
  value: CardValue;
  msToVote: number;
}

export interface Round {
  id: string;
  itemId: string;
  roundNumber: number;
  status: RoundStatus;
  startedAt: number;
  revealedAt: number | null;
  closedAt: number | null;
  /** Durante 'voting' o servidor envia apenas quem ja votou, nunca o valor. */
  votes: Vote[];
  votedParticipantIds: string[];
  consensus: ConsensusResult | null;
  finalValue: number | null;
}

export interface PokerSession {
  id: string;
  code: string;
  name: string;
  teamName: string;
  azureProject: string | null;
  azureTeam: string | null;
  sprintName: string | null;
  sprintPath: string | null;
  deckId: string;
  status: SessionStatus;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
  /** Item atualmente em discussao. */
  activeItemId: string | null;
  autoReveal: boolean;
}

/** Estado completo transmitido a cada mudanca. */
export interface RoomState {
  session: PokerSession;
  participants: Participant[];
  items: PokerItem[];
  activeRound: Round | null;
  /** Historico de rodadas do item ativo, para mostrar "2a votacao". */
  roundHistory: Round[];
  me: { id: string; role: Role } | null;
}

// ---------------------------------------------------------------------------
// Contrato de eventos do Socket.IO
// ---------------------------------------------------------------------------

export interface ClientToServerEvents {
  'session:join': (
    payload: { code: string; name: string; role: Role; scrumMasterPassword?: string },
    ack: (res: { ok: true; state: RoomState } | { ok: false; error: string }) => void,
  ) => void;
  'session:leave': () => void;

  'vote:cast': (payload: { value: CardValue }, ack: (res: { ok: boolean; error?: string }) => void) => void;
  'vote:retract': (ack: (res: { ok: boolean; error?: string }) => void) => void;

  'sm:selectItem': (payload: { itemId: string }, ack: Ack) => void;
  'sm:startRound': (ack: Ack) => void;
  'sm:reveal': (ack: Ack) => void;
  'sm:revote': (ack: Ack) => void;
  'sm:finalize': (payload: { value: number; syncToAzure: boolean }, ack: Ack) => void;
  'sm:skipItem': (ack: Ack) => void;
  'sm:setAutoReveal': (payload: { enabled: boolean }, ack: Ack) => void;
  'sm:endSession': (ack: Ack) => void;
  'sm:refreshItem': (payload: { itemId: string }, ack: Ack) => void;
}

export type Ack = (res: { ok: boolean; error?: string }) => void;

export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void;
  /** Disparado no momento da revelacao, para acionar as animacoes. */
  'round:revealed': (payload: { roundId: string; consensus: ConsensusResult }) => void;
  'item:finalized': (payload: { itemId: string; value: number; syncedToAzure: boolean }) => void;
  'session:ended': (payload: { sessionId: string }) => void;
  'toast': (payload: { level: 'info' | 'success' | 'warn' | 'error'; message: string }) => void;
}
