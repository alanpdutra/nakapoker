import { Router } from 'express';
import { z } from 'zod';
import {
  AzureError,
  addComment,
  getComments,
  getWorkItem,
  listIterations,
  listProjects,
  listSprintWorkItems,
  listTeams,
  updateWorkItem,
} from '../azure.js';
import { config, effortFieldFor } from '../config.js';

export const azureRouter = Router();

/** Traduz falhas do Azure em respostas HTTP legiveis, sem vazar o PAT. */
function handle(res: import('express').Response, err: unknown): void {
  if (err instanceof AzureError) {
    res.status(err.status >= 400 && err.status < 600 ? err.status : 502).json({ error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : 'Erro inesperado ao falar com o Azure DevOps.';
  res.status(502).json({ error: message });
}

azureRouter.get('/projects', async (_req, res) => {
  try {
    res.json(await listProjects());
  } catch (err) {
    handle(res, err);
  }
});

azureRouter.get('/projects/:project/teams', async (req, res) => {
  try {
    res.json(await listTeams(req.params.project));
  } catch (err) {
    handle(res, err);
  }
});

azureRouter.get('/projects/:project/teams/:team/iterations', async (req, res) => {
  try {
    res.json(await listIterations(req.params.project, req.params.team));
  } catch (err) {
    handle(res, err);
  }
});

const sprintItemsQuery = z.object({
  iterationPath: z.string().min(1),
  types: z.string().optional(),
});

azureRouter.get('/projects/:project/sprint-items', async (req, res) => {
  const parsed = sprintItemsQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe iterationPath.' });
    return;
  }
  try {
    const types = parsed.data.types
      ? parsed.data.types.split(',').map((t) => t.trim()).filter(Boolean)
      : undefined;
    res.json(await listSprintWorkItems(req.params.project, parsed.data.iterationPath, types));
  } catch (err) {
    handle(res, err);
  }
});

azureRouter.get('/projects/:project/workitems/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Id invalido.' });
    return;
  }
  try {
    const [item, comments] = await Promise.all([
      getWorkItem(req.params.project, id),
      getComments(req.params.project, id).catch(() => []),
    ]);
    res.json({ ...item, comments, effortField: effortFieldFor(item.type) });
  } catch (err) {
    handle(res, err);
  }
});

/**
 * Edicao de work item. So aceita campos de uma lista fechada: um PATCH livre
 * daria ao front poder de escrever qualquer campo do processo.
 */
const EDITABLE_FIELDS = new Set([
  'System.Title',
  'System.Description',
  'System.State',
  'System.Tags',
  'Microsoft.VSTS.Common.AcceptanceCriteria',
  'Microsoft.VSTS.TCM.ReproSteps',
  'Microsoft.VSTS.Common.Priority',
  'Microsoft.VSTS.Common.Severity',
  'Microsoft.VSTS.Scheduling.Effort',
  'Microsoft.VSTS.Scheduling.StoryPoints',
  'Microsoft.VSTS.Scheduling.Size',
]);

azureRouter.patch('/projects/:project/workitems/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Id invalido.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const fields: Record<string, unknown> = {};
  const rejected: string[] = [];

  for (const [key, value] of Object.entries(body ?? {})) {
    if (EDITABLE_FIELDS.has(key)) fields[key] = value;
    else rejected.push(key);
  }

  if (Object.keys(fields).length === 0) {
    res.status(400).json({
      error: rejected.length
        ? `Nenhum campo editavel enviado. Recusados: ${rejected.join(', ')}.`
        : 'Nenhum campo enviado.',
    });
    return;
  }

  try {
    const updated = await updateWorkItem(req.params.project, id, fields);
    const comments = await getComments(req.params.project, id).catch(() => []);
    res.json({ ...updated, comments, rejectedFields: rejected });
  } catch (err) {
    handle(res, err);
  }
});

const commentBody = z.object({ text: z.string().min(1).max(20000) });

azureRouter.post('/projects/:project/workitems/:id/comments', async (req, res) => {
  const id = Number(req.params.id);
  const parsed = commentBody.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Requisicao invalida.' });
    return;
  }
  try {
    res.json(await addComment(req.params.project, id, parsed.data.text));
  } catch (err) {
    handle(res, err);
  }
});

azureRouter.get('/status', (_req, res) => {
  res.json({
    configured: config.azure.configured,
    orgUrl: config.azure.configured ? config.azure.orgUrl : null,
    defaultProject: config.azure.defaultProject,
    effortField: config.azure.effortField,
    bugEffortField: config.azure.bugEffortField,
  });
});
