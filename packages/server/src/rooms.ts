import { nanoid } from 'nanoid';
import {
  type CardValue,
  type ItemComment,
  type Participant,
  type PokerItem,
  type PokerSession,
  type RoomState,
  type Role,
  type Round,
  type Vote,
  evaluateConsensus,
  getDeck,
  isNumericCard,
} from '@nalapoker/shared';
import { db, logEvent } from './db.js';

const AVATAR_COLORS = [
  '#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6',
  '#ef4444', '#0ea5e9', '#84cc16', '#f97316', '#06b6d4',
];

/** Codigo curto e legivel ao telefone: sem 0/O/1/I. */
function sessionCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

export interface CreateSessionInput {
  name: string;
  teamName: string;
  azureProject: string | null;
  azureTeam: string | null;
  sprintName: string | null;
  sprintPath: string | null;
  deckId: string;
  autoReveal: boolean;
  items: Array<Omit<PokerItem, 'id' | 'sessionId' | 'orderIndex' | 'status' | 'finalEffort' | 'syncedToAzure' | 'comments'>>;
}

// ---------------------------------------------------------------------------
// Leitura do banco -> objetos de dominio
// ---------------------------------------------------------------------------

type SessionRow = {
  id: string; code: string; name: string; team_name: string;
  azure_project: string | null; azure_team: string | null;
  sprint_name: string | null; sprint_path: string | null;
  deck_id: string; status: string; auto_reveal: number;
  active_item_id: string | null;
  created_at: number; started_at: number | null; ended_at: number | null;
};

function toSession(r: SessionRow): PokerSession {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    teamName: r.team_name,
    azureProject: r.azure_project,
    azureTeam: r.azure_team,
    sprintName: r.sprint_name,
    sprintPath: r.sprint_path,
    deckId: r.deck_id,
    status: r.status as PokerSession['status'],
    autoReveal: r.auto_reveal === 1,
    activeItemId: r.active_item_id,
    createdAt: r.created_at,
    startedAt: r.started_at,
    endedAt: r.ended_at,
  };
}

type ItemRow = {
  id: string; session_id: string; azure_id: number | null; type: string; title: string;
  state: string | null; description: string | null; acceptance_criteria: string | null;
  repro_steps: string | null; assigned_to: string | null; area_path: string | null;
  iteration_path: string | null; priority: number | null; severity: string | null;
  tags: string | null; effort: number | null; url: string | null; order_index: number;
  status: string; final_effort: number | null; synced_to_azure: number;
  comments_json: string | null;
};

function toItem(r: ItemRow): PokerItem {
  return {
    id: r.id,
    sessionId: r.session_id,
    azureId: r.azure_id,
    type: r.type,
    title: r.title,
    state: r.state ?? '',
    description: r.description,
    acceptanceCriteria: r.acceptance_criteria,
    reproSteps: r.repro_steps,
    assignedTo: r.assigned_to,
    areaPath: r.area_path,
    iterationPath: r.iteration_path,
    priority: r.priority,
    severity: r.severity,
    tags: r.tags ? (JSON.parse(r.tags) as string[]) : [],
    effort: r.effort,
    url: r.url,
    orderIndex: r.order_index,
    status: r.status as PokerItem['status'],
    finalEffort: r.final_effort,
    syncedToAzure: r.synced_to_azure === 1,
    comments: r.comments_json ? (JSON.parse(r.comments_json) as ItemComment[]) : [],
  };
}

// ---------------------------------------------------------------------------
// Sala em memoria
// ---------------------------------------------------------------------------

interface Room {
  session: PokerSession;
  /** participantId -> conjunto de sockets (uma pessoa pode ter duas abas). */
  sockets: Map<string, Set<string>>;
  activeRoundId: string | null;
  /** Momento em que o item ativo entrou em discussao. */
  itemFocusStartedAt: number | null;
}

export class RoomManager {
  private rooms = new Map<string, Room>();

  // -- criacao -------------------------------------------------------------

  createSession(input: CreateSessionInput): PokerSession {
    const id = nanoid(12);
    const now = Date.now();

    let code = sessionCode();
    while (db.prepare('SELECT 1 FROM sessions WHERE code = ?').get(code)) code = sessionCode();

    db.prepare(
      `INSERT INTO sessions (id, code, name, team_name, azure_project, azure_team,
        sprint_name, sprint_path, deck_id, status, auto_reveal, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'lobby', ?, ?)`,
    ).run(
      id, code, input.name, input.teamName, input.azureProject, input.azureTeam,
      input.sprintName, input.sprintPath, input.deckId, input.autoReveal ? 1 : 0, now,
    );

    const insertItem = db.prepare(
      `INSERT INTO items (id, session_id, azure_id, type, title, state, description,
        acceptance_criteria, repro_steps, assigned_to, area_path, iteration_path,
        priority, severity, tags, effort, url, order_index, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    );

    db.transaction(() => {
      input.items.forEach((it, i) => {
        insertItem.run(
          nanoid(12), id, it.azureId, it.type, it.title, it.state, it.description,
          it.acceptanceCriteria, it.reproSteps, it.assignedTo, it.areaPath, it.iterationPath,
          it.priority, it.severity, JSON.stringify(it.tags ?? []), it.effort, it.url, i,
        );
      });
    })();

    logEvent(id, 'session:created', { name: input.name, items: input.items.length });
    return this.getSession(id)!;
  }

  getSession(sessionId: string): PokerSession | null {
    const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as SessionRow | undefined;
    return row ? toSession(row) : null;
  }

  getSessionByCode(code: string): PokerSession | null {
    const row = db
      .prepare('SELECT * FROM sessions WHERE code = ?')
      .get(code.toUpperCase().trim()) as SessionRow | undefined;
    return row ? toSession(row) : null;
  }

  private room(sessionId: string): Room {
    let room = this.rooms.get(sessionId);
    if (!room) {
      const session = this.getSession(sessionId);
      if (!session) throw new Error('Sessao nao encontrada.');
      const active = db
        .prepare(
          `SELECT id FROM rounds WHERE session_id = ? AND status != 'closed'
           ORDER BY started_at DESC LIMIT 1`,
        )
        .get(sessionId) as { id: string } | undefined;
      room = {
        session,
        sockets: new Map(),
        activeRoundId: active?.id ?? null,
        itemFocusStartedAt: session.activeItemId ? Date.now() : null,
      };
      this.rooms.set(sessionId, room);
    }
    return room;
  }

  private syncSession(sessionId: string): void {
    const room = this.rooms.get(sessionId);
    if (room) room.session = this.getSession(sessionId)!;
  }

  // -- participantes -------------------------------------------------------

  join(sessionId: string, socketId: string, name: string, role: Role): Participant {
    const room = this.room(sessionId);
    const clean = name.trim().slice(0, 40);
    if (!clean) throw new Error('Informe um nome.');

    const existing = db
      .prepare('SELECT * FROM participants WHERE session_id = ? AND name = ?')
      .get(sessionId, clean) as { id: string; role: string } | undefined;

    let participantId: string;

    if (existing) {
      // Reconexao: mantem o historico e apenas atualiza o papel se mudou.
      participantId = existing.id;
      if (existing.role !== role) {
        db.prepare('UPDATE participants SET role = ? WHERE id = ?').run(role, participantId);
      }
    } else {
      participantId = nanoid(12);
      const count = db
        .prepare('SELECT COUNT(*) AS n FROM participants WHERE session_id = ?')
        .get(sessionId) as { n: number };
      db.prepare(
        `INSERT INTO participants (id, session_id, name, role, avatar_color, joined_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(participantId, sessionId, clean, role, AVATAR_COLORS[count.n % AVATAR_COLORS.length], Date.now());
    }

    const sockets = room.sockets.get(participantId) ?? new Set<string>();
    // Um novo intervalo de presenca so abre quando a pessoa estava ausente.
    if (sockets.size === 0) {
      db.prepare(
        'INSERT INTO presence_intervals (participant_id, session_id, connected_at) VALUES (?, ?, ?)',
      ).run(participantId, sessionId, Date.now());
      logEvent(sessionId, 'participant:joined', { participantId, name: clean, role });
    }
    sockets.add(socketId);
    room.sockets.set(participantId, sockets);

    return this.getParticipants(sessionId).find((p) => p.id === participantId)!;
  }

  /** Remove um socket. Devolve o participante se ele ficou totalmente offline. */
  disconnect(sessionId: string, participantId: string, socketId: string): boolean {
    const room = this.rooms.get(sessionId);
    if (!room) return false;

    const sockets = room.sockets.get(participantId);
    if (!sockets) return false;

    sockets.delete(socketId);
    if (sockets.size > 0) return false;

    room.sockets.delete(participantId);
    db.prepare(
      `UPDATE presence_intervals SET disconnected_at = ?
       WHERE participant_id = ? AND disconnected_at IS NULL`,
    ).run(Date.now(), participantId);
    logEvent(sessionId, 'participant:left', { participantId });
    return true;
  }

  getParticipants(sessionId: string): Participant[] {
    const room = this.rooms.get(sessionId);
    const rows = db
      .prepare('SELECT * FROM participants WHERE session_id = ? ORDER BY joined_at')
      .all(sessionId) as Array<{
      id: string; session_id: string; name: string; role: string;
      avatar_color: string; joined_at: number;
    }>;

    const now = Date.now();
    return rows.map((r) => {
      const intervals = db
        .prepare('SELECT connected_at, disconnected_at FROM presence_intervals WHERE participant_id = ?')
        .all(r.id) as Array<{ connected_at: number; disconnected_at: number | null }>;
      const totalPresenceMs = intervals.reduce(
        (sum, i) => sum + ((i.disconnected_at ?? now) - i.connected_at),
        0,
      );
      return {
        id: r.id,
        sessionId: r.session_id,
        name: r.name,
        role: r.role as Role,
        connected: (room?.sockets.get(r.id)?.size ?? 0) > 0,
        joinedAt: r.joined_at,
        totalPresenceMs,
        avatarColor: r.avatar_color,
      };
    });
  }

  // -- itens ---------------------------------------------------------------

  getItems(sessionId: string): PokerItem[] {
    const rows = db
      .prepare('SELECT * FROM items WHERE session_id = ? ORDER BY order_index')
      .all(sessionId) as ItemRow[];
    return rows.map(toItem);
  }

  getItem(itemId: string): PokerItem | null {
    const row = db.prepare('SELECT * FROM items WHERE id = ?').get(itemId) as ItemRow | undefined;
    return row ? toItem(row) : null;
  }

  /** Atualiza os campos vindos do Azure preservando o estado do jogo. */
  refreshItemFromAzure(
    itemId: string,
    data: Partial<PokerItem> & { comments?: ItemComment[] },
  ): PokerItem {
    const current = this.getItem(itemId);
    if (!current) throw new Error('Item nao encontrado.');

    db.prepare(
      `UPDATE items SET type = ?, title = ?, state = ?, description = ?,
        acceptance_criteria = ?, repro_steps = ?, assigned_to = ?, area_path = ?,
        iteration_path = ?, priority = ?, severity = ?, tags = ?, effort = ?,
        comments_json = ?
       WHERE id = ?`,
    ).run(
      data.type ?? current.type,
      data.title ?? current.title,
      data.state ?? current.state,
      data.description ?? current.description,
      data.acceptanceCriteria ?? current.acceptanceCriteria,
      data.reproSteps ?? current.reproSteps,
      data.assignedTo ?? current.assignedTo,
      data.areaPath ?? current.areaPath,
      data.iterationPath ?? current.iterationPath,
      data.priority ?? current.priority,
      data.severity ?? current.severity,
      JSON.stringify(data.tags ?? current.tags),
      data.effort ?? current.effort,
      JSON.stringify(data.comments ?? current.comments),
      itemId,
    );

    return this.getItem(itemId)!;
  }

  // -- rodadas -------------------------------------------------------------

  private roundById(roundId: string): Round | null {
    const r = db.prepare('SELECT * FROM rounds WHERE id = ?').get(roundId) as
      | {
          id: string; item_id: string; round_number: number; status: string;
          started_at: number; revealed_at: number | null; closed_at: number | null;
          final_value: number | null;
        }
      | undefined;
    if (!r) return null;

    const voteRows = db
      .prepare('SELECT * FROM votes WHERE round_id = ? ORDER BY voted_at')
      .all(roundId) as Array<{
      participant_id: string; value_numeric: number | null; value_label: string; ms_to_vote: number;
    }>;

    const votes: Vote[] = voteRows.map((v) => ({
      participantId: v.participant_id,
      value: (v.value_numeric ?? v.value_label) as CardValue,
      msToVote: v.ms_to_vote,
    }));

    const item = this.getItem(r.item_id);
    const session = item ? this.getSession(item.sessionId) : null;
    const deckId = session?.deckId ?? 'fibonacci';

    // O consenso so existe depois da revelacao - antes disso e segredo.
    let consensus: Round['consensus'] = null;
    if (r.status !== 'voting') {
      const names = new Map(this.getParticipants(item!.sessionId).map((p) => [p.id, p.name]));
      const eligible = this.getParticipants(item!.sessionId).filter((p) => p.role === 'voter');
      const missing = eligible
        .filter((p) => !votes.some((v) => v.participantId === p.id))
        .map((p) => p.name);
      consensus = evaluateConsensus(
        deckId,
        votes.map((v) => ({
          participantId: v.participantId,
          participantName: names.get(v.participantId) ?? '?',
          value: v.value,
          msToVote: v.msToVote,
        })),
        missing,
      );
    }

    return {
      id: r.id,
      itemId: r.item_id,
      roundNumber: r.round_number,
      status: r.status as Round['status'],
      startedAt: r.started_at,
      revealedAt: r.revealed_at,
      closedAt: r.closed_at,
      // Antes da revelacao o valor nao trafega: so a lista de quem ja votou.
      votes: r.status === 'voting' ? [] : votes,
      votedParticipantIds: votes.map((v) => v.participantId),
      consensus,
      finalValue: r.final_value,
    };
  }

  getActiveRound(sessionId: string): Round | null {
    const room = this.room(sessionId);
    return room.activeRoundId ? this.roundById(room.activeRoundId) : null;
  }

  getRoundHistory(itemId: string): Round[] {
    const rows = db
      .prepare("SELECT id FROM rounds WHERE item_id = ? AND status = 'closed' ORDER BY round_number")
      .all(itemId) as Array<{ id: string }>;
    return rows.map((r) => this.roundById(r.id)!).filter(Boolean);
  }

  // -- acoes do Scrum Master ----------------------------------------------

  selectItem(sessionId: string, itemId: string): void {
    const room = this.room(sessionId);
    const item = this.getItem(itemId);
    if (!item || item.sessionId !== sessionId) throw new Error('Item nao pertence a esta sessao.');

    this.accumulateFocusTime(sessionId);

    // Trocar de item fecha qualquer rodada em aberto do item anterior.
    if (room.activeRoundId) {
      const open = this.roundById(room.activeRoundId);
      if (open && open.itemId !== itemId) this.closeRound(open.id, null);
    }

    db.prepare("UPDATE sessions SET active_item_id = ?, status = 'running', started_at = COALESCE(started_at, ?) WHERE id = ?")
      .run(itemId, Date.now(), sessionId);

    const openForItem = db
      .prepare("SELECT id FROM rounds WHERE item_id = ? AND status != 'closed' ORDER BY round_number DESC LIMIT 1")
      .get(itemId) as { id: string } | undefined;

    room.activeRoundId = openForItem?.id ?? null;
    room.itemFocusStartedAt = Date.now();
    this.syncSession(sessionId);
    logEvent(sessionId, 'item:selected', { itemId, azureId: item.azureId, title: item.title });
  }

  private accumulateFocusTime(sessionId: string): void {
    const room = this.rooms.get(sessionId);
    if (!room?.session.activeItemId || !room.itemFocusStartedAt) return;
    const elapsed = Date.now() - room.itemFocusStartedAt;
    db.prepare('UPDATE items SET discussion_ms = discussion_ms + ? WHERE id = ?')
      .run(elapsed, room.session.activeItemId);
    room.itemFocusStartedAt = null;
  }

  startRound(sessionId: string): Round {
    const room = this.room(sessionId);
    const itemId = room.session.activeItemId;
    if (!itemId) throw new Error('Selecione um item antes de abrir a votacao.');

    if (room.activeRoundId) {
      const open = this.roundById(room.activeRoundId);
      if (open?.status === 'voting') throw new Error('Ja existe uma votacao aberta.');
      if (open) this.closeRound(open.id, null);
    }

    const prev = db
      .prepare('SELECT COALESCE(MAX(round_number), 0) AS n FROM rounds WHERE item_id = ?')
      .get(itemId) as { n: number };

    const roundId = nanoid(12);
    db.prepare(
      `INSERT INTO rounds (id, session_id, item_id, round_number, status, started_at)
       VALUES (?, ?, ?, ?, 'voting', ?)`,
    ).run(roundId, sessionId, itemId, prev.n + 1, Date.now());

    db.prepare("UPDATE items SET status = 'voting' WHERE id = ?").run(itemId);
    room.activeRoundId = roundId;

    logEvent(sessionId, 'round:started', { itemId, roundNumber: prev.n + 1 });
    return this.roundById(roundId)!;
  }

  castVote(sessionId: string, participantId: string, value: CardValue): void {
    const room = this.room(sessionId);
    if (!room.activeRoundId) throw new Error('Nenhuma votacao aberta.');

    const round = this.roundById(room.activeRoundId);
    if (!round || round.status !== 'voting') throw new Error('A votacao ja foi revelada.');

    const session = room.session;
    const deck = getDeck(session.deckId);
    const valid = isNumericCard(value)
      ? deck.values.includes(value)
      : deck.specials.includes(value);
    if (!valid) throw new Error('Carta invalida para este baralho.');

    const now = Date.now();
    db.prepare(
      `INSERT INTO votes (round_id, session_id, participant_id, value_numeric, value_label, ms_to_vote, voted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (round_id, participant_id) DO UPDATE SET
         value_numeric = excluded.value_numeric,
         value_label   = excluded.value_label,
         ms_to_vote    = excluded.ms_to_vote,
         voted_at      = excluded.voted_at`,
    ).run(
      round.id, sessionId, participantId,
      isNumericCard(value) ? value : null,
      String(value),
      now - round.startedAt,
      now,
    );
  }

  retractVote(sessionId: string, participantId: string): void {
    const room = this.room(sessionId);
    if (!room.activeRoundId) return;
    const round = this.roundById(room.activeRoundId);
    if (!round || round.status !== 'voting') throw new Error('A votacao ja foi revelada.');
    db.prepare('DELETE FROM votes WHERE round_id = ? AND participant_id = ?')
      .run(round.id, participantId);
  }

  /** Todos os votantes conectados ja votaram? Usado pela revelacao automatica. */
  everyoneVoted(sessionId: string): boolean {
    const room = this.room(sessionId);
    if (!room.activeRoundId) return false;
    const round = this.roundById(room.activeRoundId);
    if (!round || round.status !== 'voting') return false;

    const voters = this.getParticipants(sessionId).filter((p) => p.role === 'voter' && p.connected);
    if (voters.length === 0) return false;
    return voters.every((p) => round.votedParticipantIds.includes(p.id));
  }

  reveal(sessionId: string): Round {
    const room = this.room(sessionId);
    if (!room.activeRoundId) throw new Error('Nenhuma votacao aberta.');

    const round = this.roundById(room.activeRoundId);
    if (!round) throw new Error('Rodada nao encontrada.');
    if (round.status !== 'voting') return round;

    db.prepare("UPDATE rounds SET status = 'revealed', revealed_at = ? WHERE id = ?")
      .run(Date.now(), round.id);

    const revealed = this.roundById(round.id)!;
    const c = revealed.consensus!;

    // Congela as metricas: os indicadores historicos nao dependem de recalculo.
    db.prepare(
      `UPDATE rounds SET outcome = ?, spread = ?, agreement = ?,
        vote_min = ?, vote_max = ?, vote_mean = ?, vote_median = ? WHERE id = ?`,
    ).run(c.outcome, c.spread, c.agreementScore, c.min, c.max, c.mean, c.median, round.id);

    logEvent(sessionId, 'round:revealed', {
      itemId: round.itemId,
      roundNumber: round.roundNumber,
      outcome: c.outcome,
      spread: c.spread,
    });

    return this.roundById(round.id)!;
  }

  /** Fecha a rodada atual e abre outra para o mesmo item. */
  revote(sessionId: string): Round {
    const room = this.room(sessionId);
    if (room.activeRoundId) this.closeRound(room.activeRoundId, null);
    room.activeRoundId = null;
    const round = this.startRound(sessionId);
    logEvent(sessionId, 'round:revote', { itemId: round.itemId, roundNumber: round.roundNumber });
    return round;
  }

  private closeRound(roundId: string, finalValue: number | null): void {
    db.prepare("UPDATE rounds SET status = 'closed', closed_at = ?, final_value = ? WHERE id = ?")
      .run(Date.now(), finalValue, roundId);
  }

  finalizeItem(sessionId: string, value: number): PokerItem {
    const room = this.room(sessionId);
    const itemId = room.session.activeItemId;
    if (!itemId) throw new Error('Nenhum item em discussao.');

    if (room.activeRoundId) {
      this.closeRound(room.activeRoundId, value);
      room.activeRoundId = null;
    }

    this.accumulateFocusTime(sessionId);
    room.itemFocusStartedAt = Date.now();

    db.prepare("UPDATE items SET final_effort = ?, status = 'estimated' WHERE id = ?")
      .run(value, itemId);

    logEvent(sessionId, 'item:finalized', { itemId, value });
    return this.getItem(itemId)!;
  }

  markSynced(itemId: string, synced: boolean): void {
    db.prepare('UPDATE items SET synced_to_azure = ? WHERE id = ?').run(synced ? 1 : 0, itemId);
  }

  skipItem(sessionId: string): void {
    const room = this.room(sessionId);
    const itemId = room.session.activeItemId;
    if (!itemId) return;
    if (room.activeRoundId) {
      this.closeRound(room.activeRoundId, null);
      room.activeRoundId = null;
    }
    db.prepare("UPDATE items SET status = 'skipped' WHERE id = ?").run(itemId);
    logEvent(sessionId, 'item:skipped', { itemId });
  }

  setAutoReveal(sessionId: string, enabled: boolean): void {
    db.prepare('UPDATE sessions SET auto_reveal = ? WHERE id = ?').run(enabled ? 1 : 0, sessionId);
    this.syncSession(sessionId);
  }

  endSession(sessionId: string): void {
    const room = this.room(sessionId);
    this.accumulateFocusTime(sessionId);
    if (room.activeRoundId) {
      this.closeRound(room.activeRoundId, null);
      room.activeRoundId = null;
    }
    const now = Date.now();
    db.prepare("UPDATE sessions SET status = 'finished', ended_at = ?, active_item_id = NULL WHERE id = ?")
      .run(now, sessionId);
    db.prepare(
      'UPDATE presence_intervals SET disconnected_at = ? WHERE session_id = ? AND disconnected_at IS NULL',
    ).run(now, sessionId);
    this.syncSession(sessionId);
    logEvent(sessionId, 'session:ended', {});
  }

  // -- estado transmitido --------------------------------------------------

  getState(sessionId: string, me: { id: string; role: Role } | null): RoomState {
    const room = this.room(sessionId);
    const session = this.getSession(sessionId)!;
    room.session = session;

    return {
      session,
      participants: this.getParticipants(sessionId),
      items: this.getItems(sessionId),
      activeRound: room.activeRoundId ? this.roundById(room.activeRoundId) : null,
      roundHistory: session.activeItemId ? this.getRoundHistory(session.activeItemId) : [],
      me,
    };
  }
}

export const rooms = new RoomManager();
