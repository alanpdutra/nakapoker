import { Router } from 'express';
import { buildPersonTrends, buildReport, buildTrends } from '../stats.js';

export const reportsRouter = Router();

/** Escapa um campo para CSV com separador ';' (padrao do Excel pt-BR). */
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csv(rows: unknown[][]): string {
  // BOM para o Excel reconhecer UTF-8 e nao quebrar acentos.
  return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
}

const secs = (ms: number | null): string =>
  ms === null ? '' : (ms / 1000).toFixed(1).replace('.', ',');

/** Excel pt-BR le decimal com virgula; misturar separadores quebra formulas. */
const dec = (value: number | null, digits = 2): string =>
  value === null ? '' : value.toFixed(digits).replace('.', ',');

const ROLE_PT: Record<string, string> = {
  scrum_master: 'Scrum Master',
  voter: 'Votante',
  observer: 'Observador',
};

const OUTCOME_PT: Record<string, string> = {
  unanimous: 'consenso',
  near: 'quase consenso',
  diverged: 'divergencia',
  inconclusive: 'sem estimativa',
};

const iso = (ms: number | null): string => (ms ? new Date(ms).toISOString() : '');

reportsRouter.get('/trends', (req, res) => {
  const team = typeof req.query.team === 'string' && req.query.team ? req.query.team : undefined;
  res.json(buildTrends(team));
});

reportsRouter.get('/people', (req, res) => {
  const team = typeof req.query.team === 'string' && req.query.team ? req.query.team : undefined;
  res.json(buildPersonTrends(team));
});

reportsRouter.get('/:sessionId', (req, res) => {
  const report = buildReport(req.params.sessionId);
  if (!report) {
    res.status(404).json({ error: 'Sessao nao encontrada.' });
    return;
  }
  res.json(report);
});

reportsRouter.get('/:sessionId/votes.csv', (req, res) => {
  const report = buildReport(req.params.sessionId);
  if (!report) {
    res.status(404).json({ error: 'Sessao nao encontrada.' });
    return;
  }

  const rows: unknown[][] = [
    [
      'Sessao', 'Codigo', 'Time', 'Sprint', 'Item Azure', 'Tipo', 'Titulo',
      'Rodada', 'Participante', 'Voto', 'Tempo ate votar (s)',
      'Resultado da rodada', 'Distancia', 'Menor', 'Maior', 'Mediana',
      'Valor final do item', 'Gravado no Azure',
    ],
  ];

  for (const item of report.items) {
    for (const round of item.rounds) {
      for (const vote of round.votes) {
        rows.push([
          report.session.name,
          report.session.code,
          report.session.teamName,
          report.session.sprintName,
          item.azureId,
          item.type,
          item.title,
          round.roundNumber,
          vote.name,
          vote.value,
          secs(vote.msToVote),
          round.outcome ? (OUTCOME_PT[round.outcome] ?? round.outcome) : '',
          round.spread,
          dec(round.min, 1),
          dec(round.max, 1),
          dec(round.median, 1),
          dec(item.finalEffort, 1),
          item.syncedToAzure ? 'Sim' : 'Nao',
        ]);
      }
    }
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="nalapoker-votos-${report.session.code}.csv"`,
  );
  res.send(csv(rows));
});

reportsRouter.get('/:sessionId/participantes.csv', (req, res) => {
  const report = buildReport(req.params.sessionId);
  if (!report) {
    res.status(404).json({ error: 'Sessao nao encontrada.' });
    return;
  }

  const rows: unknown[][] = [
    [
      'Sessao', 'Codigo', 'Time', 'Sprint', 'Participante', 'Papel',
      'Entrou em', 'Tempo de participacao (s)', '% da sessao',
      'Rodadas elegiveis', 'Votos', 'Abstencoes',
      'Tempo medio ate votar (s)', 'Mais rapido (s)', 'Mais lento (s)',
      'Vies de estimativa', 'Alinhamento com a mediana',
    ],
  ];

  for (const p of report.participants) {
    rows.push([
      report.session.name,
      report.session.code,
      report.session.teamName,
      report.session.sprintName,
      p.name,
      ROLE_PT[p.role] ?? p.role,
      iso(report.session.startedAt),
      secs(p.presenceMs),
      (p.presencePct * 100).toFixed(0) + '%',
      p.roundsEligible,
      p.votesCast,
      p.abstentions,
      secs(p.avgMsToVote),
      secs(p.fastestMsToVote),
      secs(p.slowestMsToVote),
      dec(p.estimationBias),
      p.alignmentRate === null ? '' : (p.alignmentRate * 100).toFixed(0) + '%',
    ]);
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="nalapoker-participantes-${report.session.code}.csv"`,
  );
  res.send(csv(rows));
});
