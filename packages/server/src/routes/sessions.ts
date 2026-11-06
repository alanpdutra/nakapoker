import { Router } from 'express';
import { z } from 'zod';
import { DECKS, DEFAULT_DECK_ID } from '@nalapoker/shared';
import { config } from '../config.js';
import { db } from '../db.js';
import { rooms } from '../rooms.js';

export const sessionsRouter = Router();

const itemSchema = z.object({
  azureId: z.number().int().nullable().default(null),
  type: z.string().min(1).default('Product Backlog Item'),
  title: z.string().min(1),
  state: z.string().default(''),
  description: z.string().nullable().default(null),
  acceptanceCriteria: z.string().nullable().default(null),
  reproSteps: z.string().nullable().default(null),
  assignedTo: z.string().nullable().default(null),
  areaPath: z.string().nullable().default(null),
  iterationPath: z.string().nullable().default(null),
  priority: z.number().nullable().default(null),
  severity: z.string().nullable().default(null),
  tags: z.array(z.string()).default([]),
  effort: z.number().nullable().default(null),
  url: z.string().nullable().default(null),
});

const createSchema = z.object({
  name: z.string().min(1).max(120),
  teamName: z.string().min(1).max(120),
  azureProject: z.string().nullable().default(null),
  azureTeam: z.string().nullable().default(null),
  sprintName: z.string().nullable().default(null),
  sprintPath: z.string().nullable().default(null),
  deckId: z.string().default(DEFAULT_DECK_ID),
  autoReveal: z.boolean().default(false),
  scrumMasterPassword: z.string().optional(),
  items: z.array(itemSchema).min(1, 'Adicione ao menos um item para estimar.'),
});

sessionsRouter.post('/', (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados invalidos.' });
    return;
  }
  const input = parsed.data;

  if (config.scrumMasterPassword && input.scrumMasterPassword !== config.scrumMasterPassword) {
    res.status(401).json({ error: 'Senha de Scrum Master incorreta.' });
    return;
  }

  if (!DECKS[input.deckId]) {
    res.status(400).json({ error: 'Baralho desconhecido.' });
    return;
  }

  const session = rooms.createSession({
    name: input.name,
    teamName: input.teamName,
    azureProject: input.azureProject,
    azureTeam: input.azureTeam,
    sprintName: input.sprintName,
    sprintPath: input.sprintPath,
    deckId: input.deckId,
    autoReveal: input.autoReveal,
    items: input.items,
  });

  res.status(201).json({ id: session.id, code: session.code });
});

/** Consulta publica minima: so o suficiente para a tela de entrada. */
sessionsRouter.get('/by-code/:code', (req, res) => {
  const session = rooms.getSessionByCode(req.params.code);
  if (!session) {
    res.status(404).json({ error: 'Sala nao encontrada.' });
    return;
  }
  res.json({
    id: session.id,
    code: session.code,
    name: session.name,
    teamName: session.teamName,
    sprintName: session.sprintName,
    status: session.status,
    deckId: session.deckId,
    itemCount: rooms.getItems(session.id).length,
  });
});

sessionsRouter.get('/', (req, res) => {
  const team = typeof req.query.team === 'string' ? req.query.team : null;
  const rows = (
    team
      ? db.prepare(
          `SELECT id, code, name, team_name, sprint_name, status, created_at, ended_at
           FROM sessions WHERE team_name = ? ORDER BY created_at DESC LIMIT 100`,
        ).all(team)
      : db.prepare(
          `SELECT id, code, name, team_name, sprint_name, status, created_at, ended_at
           FROM sessions ORDER BY created_at DESC LIMIT 100`,
        ).all()
  ) as Array<{
    id: string; code: string; name: string; team_name: string;
    sprint_name: string | null; status: string; created_at: number; ended_at: number | null;
  }>;

  res.json(
    rows.map((r) => {
      const counts = db
        .prepare(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN status = 'estimated' THEN 1 ELSE 0 END) AS estimated
           FROM items WHERE session_id = ?`,
        )
        .get(r.id) as { total: number; estimated: number | null };
      return {
        id: r.id,
        code: r.code,
        name: r.name,
        teamName: r.team_name,
        sprintName: r.sprint_name,
        status: r.status,
        createdAt: r.created_at,
        endedAt: r.ended_at,
        itemsTotal: counts.total,
        itemsEstimated: counts.estimated ?? 0,
      };
    }),
  );
});

sessionsRouter.get('/teams', (_req, res) => {
  const rows = db
    .prepare('SELECT DISTINCT team_name FROM sessions ORDER BY team_name')
    .all() as Array<{ team_name: string }>;
  res.json(rows.map((r) => r.team_name));
});
