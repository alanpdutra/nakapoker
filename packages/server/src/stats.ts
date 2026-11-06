import { nearestCard, voterBias } from '@nalapoker/shared';
import { db } from './db.js';

export interface ParticipantReport {
  id: string;
  name: string;
  role: string;
  /** Tempo somado de conexao na sessao. */
  presenceMs: number;
  /** Percentual da duracao da sessao em que esteve presente. */
  presencePct: number;
  votesCast: number;
  roundsEligible: number;
  /** Quantas rodadas abertas enquanto estava presente ele deixou passar. */
  abstentions: number;
  avgMsToVote: number | null;
  fastestMsToVote: number | null;
  slowestMsToVote: number | null;
  /**
   * Desvio medio em posicoes do baralho contra a mediana do time.
   * Positivo = costuma estimar acima do time; negativo = abaixo.
   */
  estimationBias: number | null;
  /** Fracao de votos que caiu exatamente na mediana do time. */
  alignmentRate: number | null;
}

export interface RoundReport {
  roundNumber: number;
  startedAt: number;
  revealedAt: number | null;
  durationMs: number | null;
  outcome: string | null;
  spread: number | null;
  agreement: number | null;
  min: number | null;
  max: number | null;
  mean: number | null;
  median: number | null;
  votes: Array<{ participantId: string; name: string; value: string; msToVote: number }>;
}

export interface ItemReport {
  id: string;
  azureId: number | null;
  type: string;
  title: string;
  status: string;
  /** Esforco que o item tinha no Azure antes da sessao. */
  previousEffort: number | null;
  finalEffort: number | null;
  syncedToAzure: boolean;
  discussionMs: number;
  roundCount: number;
  rounds: RoundReport[];
  url: string | null;
}

export interface SessionReport {
  session: {
    id: string;
    code: string;
    name: string;
    teamName: string;
    sprintName: string | null;
    azureProject: string | null;
    deckId: string;
    status: string;
    createdAt: number;
    startedAt: number | null;
    endedAt: number | null;
    durationMs: number;
  };
  participants: ParticipantReport[];
  items: ItemReport[];
  indicators: {
    itemsTotal: number;
    itemsEstimated: number;
    itemsSkipped: number;
    pointsTotal: number;
    /** Rodadas reveladas em que houve unanimidade, sobre o total revelado. */
    consensusRate: number | null;
    /** Itens resolvidos na primeira rodada - o melhor sinal de alinhamento. */
    firstRoundConsensusRate: number | null;
    avgRoundsPerItem: number | null;
    avgSpread: number | null;
    /** Media do agreementScore de todas as rodadas: 1 = time totalmente coeso. */
    cohesionScore: number | null;
    avgMsToVote: number | null;
    avgDiscussionMsPerItem: number | null;
    /** Itens que mais custaram consenso. */
    mostDivergent: Array<{
      itemId: string;
      azureId: number | null;
      title: string;
      maxSpread: number;
      rounds: number;
    }>;
  };
}


function avg(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function round2(v: number | null): number | null {
  return v === null ? null : Math.round(v * 100) / 100;
}

export function buildReport(sessionId: string): SessionReport | null {
  const s = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as
    | {
        id: string; code: string; name: string; team_name: string; sprint_name: string | null;
        azure_project: string | null; deck_id: string; status: string;
        created_at: number; started_at: number | null; ended_at: number | null;
      }
    | undefined;
  if (!s) return null;

  const sessionStart = s.started_at ?? s.created_at;
  const sessionEnd = s.ended_at ?? Date.now();
  const durationMs = Math.max(0, sessionEnd - sessionStart);

  // -- itens e rodadas -----------------------------------------------------

  const itemRows = db
    .prepare('SELECT * FROM items WHERE session_id = ? ORDER BY order_index')
    .all(sessionId) as Array<{
    id: string; azure_id: number | null; type: string; title: string; status: string;
    effort: number | null; final_effort: number | null; synced_to_azure: number;
    discussion_ms: number; url: string | null;
  }>;

  const participantNames = new Map(
    (db.prepare('SELECT id, name FROM participants WHERE session_id = ?').all(sessionId) as Array<{
      id: string; name: string;
    }>).map((p) => [p.id, p.name]),
  );

  /** Mediana de cada rodada, para calcular o vies individual. */
  const roundMedians = new Map<string, number>();

  const items: ItemReport[] = itemRows.map((it) => {
    const roundRows = db
      .prepare('SELECT * FROM rounds WHERE item_id = ? ORDER BY round_number')
      .all(it.id) as Array<{
      id: string; round_number: number; started_at: number; revealed_at: number | null;
      outcome: string | null; spread: number | null; agreement: number | null;
      vote_min: number | null; vote_max: number | null; vote_mean: number | null;
      vote_median: number | null;
    }>;

    const rounds: RoundReport[] = roundRows.map((r) => {
      const voteRows = db
        .prepare('SELECT * FROM votes WHERE round_id = ? ORDER BY voted_at')
        .all(r.id) as Array<{
        participant_id: string; value_label: string; ms_to_vote: number;
      }>;

      if (r.vote_median !== null) roundMedians.set(r.id, r.vote_median);

      return {
        roundNumber: r.round_number,
        startedAt: r.started_at,
        revealedAt: r.revealed_at,
        durationMs: r.revealed_at ? r.revealed_at - r.started_at : null,
        outcome: r.outcome,
        spread: r.spread,
        agreement: round2(r.agreement),
        min: r.vote_min,
        max: r.vote_max,
        mean: round2(r.vote_mean),
        median: r.vote_median,
        votes: voteRows.map((v) => ({
          participantId: v.participant_id,
          name: participantNames.get(v.participant_id) ?? 'Desconhecido',
          value: v.value_label === 'cafe' ? '☕' : v.value_label,
          msToVote: v.ms_to_vote,
        })),
      };
    });

    return {
      id: it.id,
      azureId: it.azure_id,
      type: it.type,
      title: it.title,
      status: it.status,
      previousEffort: it.effort,
      finalEffort: it.final_effort,
      syncedToAzure: it.synced_to_azure === 1,
      discussionMs: it.discussion_ms,
      roundCount: rounds.length,
      rounds,
      url: it.url,
    };
  });

  // -- participantes -------------------------------------------------------

  const partRows = db
    .prepare('SELECT * FROM participants WHERE session_id = ? ORDER BY joined_at')
    .all(sessionId) as Array<{ id: string; name: string; role: string; joined_at: number }>;

  const participants: ParticipantReport[] = partRows.map((p) => {
    const intervals = db
      .prepare('SELECT connected_at, disconnected_at FROM presence_intervals WHERE participant_id = ?')
      .all(p.id) as Array<{ connected_at: number; disconnected_at: number | null }>;
    const presenceMs = intervals.reduce(
      (sum, i) => sum + ((i.disconnected_at ?? sessionEnd) - i.connected_at),
      0,
    );

    const voteRows = db
      .prepare(
        `SELECT v.round_id, v.value_numeric, v.ms_to_vote
         FROM votes v WHERE v.participant_id = ?`,
      )
      .all(p.id) as Array<{ round_id: string; value_numeric: number | null; ms_to_vote: number }>;

    const times = voteRows.map((v) => v.ms_to_vote);

    // Rodadas que abriram enquanto a pessoa estava conectada.
    const eligibleRounds = db
      .prepare('SELECT id, started_at FROM rounds WHERE session_id = ?')
      .all(sessionId) as Array<{ id: string; started_at: number }>;
    const present = eligibleRounds.filter((r) =>
      intervals.some(
        (i) => r.started_at >= i.connected_at && r.started_at <= (i.disconnected_at ?? sessionEnd),
      ),
    );

    const biases: number[] = [];
    let aligned = 0;
    let comparable = 0;
    for (const v of voteRows) {
      if (v.value_numeric === null) continue;
      const med = roundMedians.get(v.round_id);
      if (med === undefined) continue;
      comparable++;
      biases.push(voterBias(s.deck_id, v.value_numeric, med));
      if (v.value_numeric === nearestCard(s.deck_id, med)) aligned++;
    }

    return {
      id: p.id,
      name: p.name,
      role: p.role,
      presenceMs,
      presencePct: durationMs > 0 ? Math.min(1, presenceMs / durationMs) : 0,
      votesCast: voteRows.length,
      roundsEligible: present.length,
      abstentions: Math.max(0, present.length - voteRows.length),
      avgMsToVote: times.length ? Math.round(avg(times)!) : null,
      fastestMsToVote: times.length ? Math.min(...times) : null,
      slowestMsToVote: times.length ? Math.max(...times) : null,
      estimationBias: biases.length ? round2(avg(biases)) : null,
      alignmentRate: comparable > 0 ? round2(aligned / comparable) : null,
    };
  });

  // -- indicadores ---------------------------------------------------------

  const allRounds = items.flatMap((i) => i.rounds).filter((r) => r.outcome !== null);
  const unanimous = allRounds.filter((r) => r.outcome === 'unanimous').length;

  const estimatedItems = items.filter((i) => i.status === 'estimated');
  const firstRoundWins = estimatedItems.filter(
    (i) => i.rounds.length === 1 && i.rounds[0]?.outcome === 'unanimous',
  ).length;

  const spreads = allRounds.map((r) => r.spread).filter((v): v is number => v !== null);
  const agreements = allRounds
    .map((r) => r.agreement)
    .filter((v): v is number => v !== null);
  const allVoteTimes = items.flatMap((i) => i.rounds.flatMap((r) => r.votes.map((v) => v.msToVote)));

  const mostDivergent = items
    .map((i) => ({
      itemId: i.id,
      azureId: i.azureId,
      title: i.title,
      maxSpread: Math.max(0, ...i.rounds.map((r) => r.spread ?? 0)),
      rounds: i.rounds.length,
    }))
    .filter((i) => i.rounds > 0)
    .sort((a, b) => b.maxSpread - a.maxSpread || b.rounds - a.rounds)
    .slice(0, 5);

  return {
    session: {
      id: s.id,
      code: s.code,
      name: s.name,
      teamName: s.team_name,
      sprintName: s.sprint_name,
      azureProject: s.azure_project,
      deckId: s.deck_id,
      status: s.status,
      createdAt: s.created_at,
      startedAt: s.started_at,
      endedAt: s.ended_at,
      durationMs,
    },
    participants,
    items,
    indicators: {
      itemsTotal: items.length,
      itemsEstimated: estimatedItems.length,
      itemsSkipped: items.filter((i) => i.status === 'skipped').length,
      pointsTotal: estimatedItems.reduce((sum, i) => sum + (i.finalEffort ?? 0), 0),
      consensusRate: allRounds.length ? round2(unanimous / allRounds.length) : null,
      firstRoundConsensusRate: estimatedItems.length
        ? round2(firstRoundWins / estimatedItems.length)
        : null,
      avgRoundsPerItem: estimatedItems.length
        ? round2(avg(estimatedItems.map((i) => i.rounds.length)))
        : null,
      avgSpread: round2(avg(spreads)),
      cohesionScore: round2(avg(agreements)),
      avgMsToVote: allVoteTimes.length ? Math.round(avg(allVoteTimes)!) : null,
      avgDiscussionMsPerItem: estimatedItems.length
        ? Math.round(avg(estimatedItems.map((i) => i.discussionMs))!)
        : null,
      mostDivergent,
    },
  };
}

// ---------------------------------------------------------------------------
// Indicadores entre sessoes: e aqui que se ve o time evoluindo (ou nao)
// ---------------------------------------------------------------------------

export interface TrendPoint {
  sessionId: string;
  code: string;
  name: string;
  teamName: string;
  sprintName: string | null;
  endedAt: number | null;
  itemsEstimated: number;
  pointsTotal: number;
  cohesionScore: number | null;
  firstRoundConsensusRate: number | null;
  avgRoundsPerItem: number | null;
  avgMsToVote: number | null;
  participants: number;
}

export function buildTrends(teamName?: string, limit = 24): TrendPoint[] {
  const rows = (
    teamName
      ? db.prepare(
          `SELECT id FROM sessions WHERE team_name = ? AND status = 'finished'
           ORDER BY COALESCE(ended_at, created_at) DESC LIMIT ?`,
        ).all(teamName, limit)
      : db.prepare(
          `SELECT id FROM sessions WHERE status = 'finished'
           ORDER BY COALESCE(ended_at, created_at) DESC LIMIT ?`,
        ).all(limit)
  ) as Array<{ id: string }>;

  return rows
    .map((r) => buildReport(r.id))
    .filter((r): r is SessionReport => r !== null)
    .map((r) => ({
      sessionId: r.session.id,
      code: r.session.code,
      name: r.session.name,
      teamName: r.session.teamName,
      sprintName: r.session.sprintName,
      endedAt: r.session.endedAt,
      itemsEstimated: r.indicators.itemsEstimated,
      pointsTotal: r.indicators.pointsTotal,
      cohesionScore: r.indicators.cohesionScore,
      firstRoundConsensusRate: r.indicators.firstRoundConsensusRate,
      avgRoundsPerItem: r.indicators.avgRoundsPerItem,
      avgMsToVote: r.indicators.avgMsToVote,
      participants: r.participants.length,
    }))
    .reverse();
}

/** Consolidado por pessoa ao longo de varias sessoes do mesmo time. */
export interface PersonTrend {
  name: string;
  sessions: number;
  totalVotes: number;
  avgMsToVote: number | null;
  estimationBias: number | null;
  alignmentRate: number | null;
  avgPresencePct: number | null;
}

export function buildPersonTrends(teamName?: string, limit = 24): PersonTrend[] {
  const reports = buildTrends(teamName, limit)
    .map((t) => buildReport(t.sessionId))
    .filter((r): r is SessionReport => r !== null);

  const acc = new Map<string, ParticipantReport[]>();
  for (const rep of reports) {
    for (const p of rep.participants) {
      if (p.role === 'observer') continue;
      const list = acc.get(p.name) ?? [];
      list.push(p);
      acc.set(p.name, list);
    }
  }

  return [...acc.entries()]
    .map(([name, entries]) => {
      const pick = (fn: (p: ParticipantReport) => number | null): number | null =>
        avg(entries.map(fn).filter((v): v is number => v !== null));
      return {
        name,
        sessions: entries.length,
        totalVotes: entries.reduce((sum, e) => sum + e.votesCast, 0),
        avgMsToVote: round2(pick((p) => p.avgMsToVote)),
        estimationBias: round2(pick((p) => p.estimationBias)),
        alignmentRate: round2(pick((p) => p.alignmentRate)),
        avgPresencePct: round2(pick((p) => p.presencePct)),
      };
    })
    .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name, 'pt-BR'));
}

