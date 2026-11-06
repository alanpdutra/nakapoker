import { config, effortFieldFor } from './config.js';

const API = '7.1';
const API_PREVIEW = '7.1-preview.4';

export class AzureError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'AzureError';
  }
}

function authHeader(): string {
  // O Azure DevOps espera Basic com usuario vazio e o PAT como senha.
  return 'Basic ' + Buffer.from(`:${config.azure.pat}`).toString('base64');
}

async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  if (!config.azure.configured) {
    throw new AzureError(
      'Azure DevOps nao configurado. Preencha AZURE_ORG_URL e AZURE_PAT no arquivo .env.',
      503,
    );
  }

  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: authHeader(),
      Accept: 'application/json',
      ...(init.headers ?? {}),
    },
  });

  const text = await res.text();

  if (!res.ok) {
    // Um PAT invalido faz o Azure devolver a pagina de login em HTML com 203.
    if (text.trimStart().startsWith('<')) {
      throw new AzureError(
        'O Azure DevOps respondeu com uma pagina de login. O PAT provavelmente expirou ou nao tem escopo suficiente.',
        401,
      );
    }
    let detail = text.slice(0, 500);
    try {
      const parsed = JSON.parse(text) as { message?: string };
      if (parsed.message) detail = parsed.message;
    } catch {
      /* mantem o texto cru */
    }
    throw new AzureError(`Azure DevOps ${res.status}: ${detail}`, res.status);
  }

  if (res.status === 203 || text.trimStart().startsWith('<')) {
    throw new AzureError(
      'Autenticacao recusada pelo Azure DevOps. Verifique AZURE_PAT e seus escopos.',
      401,
    );
  }

  return text ? (JSON.parse(text) as T) : ({} as T);
}

const enc = encodeURIComponent;

// ---------------------------------------------------------------------------
// Descoberta: projetos, times, sprints
// ---------------------------------------------------------------------------

export interface AzureProject {
  id: string;
  name: string;
}

export async function listProjects(): Promise<AzureProject[]> {
  const data = await call<{ value: AzureProject[] }>(
    `${config.azure.orgUrl}/_apis/projects?$top=500&api-version=${API}`,
  );
  return data.value
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export interface AzureTeam {
  id: string;
  name: string;
}

export async function listTeams(project: string): Promise<AzureTeam[]> {
  const data = await call<{ value: AzureTeam[] }>(
    `${config.azure.orgUrl}/_apis/projects/${enc(project)}/teams?$top=500&api-version=${API}`,
  );
  return data.value
    .map((t) => ({ id: t.id, name: t.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export interface AzureIteration {
  id: string;
  name: string;
  path: string;
  startDate: string | null;
  finishDate: string | null;
  timeFrame: 'past' | 'current' | 'future' | null;
}

export async function listIterations(project: string, team: string): Promise<AzureIteration[]> {
  const data = await call<{
    value: Array<{
      id: string;
      name: string;
      path: string;
      attributes?: { startDate?: string; finishDate?: string; timeFrame?: string };
    }>;
  }>(
    `${config.azure.orgUrl}/${enc(project)}/${enc(team)}/_apis/work/teamsettings/iterations?api-version=${API}`,
  );

  return data.value.map((it) => ({
    id: it.id,
    name: it.name,
    path: it.path,
    startDate: it.attributes?.startDate ?? null,
    finishDate: it.attributes?.finishDate ?? null,
    timeFrame: (it.attributes?.timeFrame as AzureIteration['timeFrame']) ?? null,
  }));
}

// ---------------------------------------------------------------------------
// Work items
// ---------------------------------------------------------------------------

export interface AzureWorkItem {
  azureId: number;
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
}

type Fields = Record<string, unknown>;

const FIELD_LIST = [
  'System.Id',
  'System.WorkItemType',
  'System.Title',
  'System.State',
  'System.Description',
  'System.AssignedTo',
  'System.AreaPath',
  'System.IterationPath',
  'System.Tags',
  'Microsoft.VSTS.Common.AcceptanceCriteria',
  'Microsoft.VSTS.TCM.ReproSteps',
  'Microsoft.VSTS.Common.Priority',
  'Microsoft.VSTS.Common.Severity',
  'Microsoft.VSTS.Scheduling.Effort',
  'Microsoft.VSTS.Scheduling.StoryPoints',
  'Microsoft.VSTS.Scheduling.Size',
];

function str(fields: Fields, key: string): string | null {
  const v = fields[key];
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function num(fields: Fields, key: string): number | null {
  const v = fields[key];
  return typeof v === 'number' ? v : null;
}

function webUrl(project: string, id: number): string {
  return `${config.azure.orgUrl}/${enc(project)}/_workitems/edit/${id}`;
}

function mapWorkItem(project: string, id: number, fields: Fields): AzureWorkItem {
  const assigned = fields['System.AssignedTo'] as { displayName?: string } | undefined;
  const tagsRaw = str(fields, 'System.Tags');

  return {
    azureId: id,
    type: str(fields, 'System.WorkItemType') ?? 'Work Item',
    title: str(fields, 'System.Title') ?? '(sem titulo)',
    state: str(fields, 'System.State') ?? '',
    description: str(fields, 'System.Description'),
    acceptanceCriteria: str(fields, 'Microsoft.VSTS.Common.AcceptanceCriteria'),
    reproSteps: str(fields, 'Microsoft.VSTS.TCM.ReproSteps'),
    assignedTo: assigned?.displayName ?? null,
    areaPath: str(fields, 'System.AreaPath'),
    iterationPath: str(fields, 'System.IterationPath'),
    priority: num(fields, 'Microsoft.VSTS.Common.Priority'),
    severity: str(fields, 'Microsoft.VSTS.Common.Severity'),
    tags: tagsRaw ? tagsRaw.split(';').map((t) => t.trim()).filter(Boolean) : [],
    effort:
      num(fields, 'Microsoft.VSTS.Scheduling.Effort') ??
      num(fields, 'Microsoft.VSTS.Scheduling.StoryPoints') ??
      num(fields, 'Microsoft.VSTS.Scheduling.Size'),
    url: webUrl(project, id),
  };
}

/** Busca PBIs e Bugs de uma sprint, na ordem do backlog. */
export async function listSprintWorkItems(
  project: string,
  iterationPath: string,
  types: string[] = ['Product Backlog Item', 'Bug', 'User Story'],
): Promise<AzureWorkItem[]> {
  const typeList = types.map((t) => `'${t.replace(/'/g, "''")}'`).join(', ');
  const safePath = iterationPath.replace(/'/g, "''");

  const wiql = `
    SELECT [System.Id]
    FROM WorkItems
    WHERE [System.TeamProject] = @project
      AND [System.IterationPath] UNDER '${safePath}'
      AND [System.WorkItemType] IN (${typeList})
      AND [System.State] NOT IN ('Removed', 'Closed', 'Done')
    ORDER BY [Microsoft.VSTS.Common.BacklogPriority] ASC, [System.Id] ASC
  `;

  const result = await call<{ workItems: Array<{ id: number }> }>(
    `${config.azure.orgUrl}/${enc(project)}/_apis/wit/wiql?api-version=${API}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: wiql }),
    },
  );

  const ids = (result.workItems ?? []).map((w) => w.id);
  if (ids.length === 0) return [];

  return getWorkItemsBatch(project, ids);
}

/** O endpoint em lote aceita no maximo 200 ids por chamada. */
export async function getWorkItemsBatch(project: string, ids: number[]): Promise<AzureWorkItem[]> {
  const out: AzureWorkItem[] = [];

  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const data = await call<{ value: Array<{ id: number; fields: Fields }> }>(
      `${config.azure.orgUrl}/_apis/wit/workitemsbatch?api-version=${API}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: chunk, fields: FIELD_LIST }),
      },
    );
    for (const wi of data.value) out.push(mapWorkItem(project, wi.id, wi.fields));
  }

  // Preserva a ordem de backlog devolvida pelo WIQL.
  const order = new Map(ids.map((id, i) => [id, i]));
  return out.sort((a, b) => (order.get(a.azureId) ?? 0) - (order.get(b.azureId) ?? 0));
}

export async function getWorkItem(project: string, id: number): Promise<AzureWorkItem> {
  const data = await call<{ id: number; fields: Fields }>(
    `${config.azure.orgUrl}/${enc(project)}/_apis/wit/workitems/${id}?api-version=${API}`,
  );
  return mapWorkItem(project, data.id, data.fields);
}

export interface AzureComment {
  id: number;
  author: string;
  text: string;
  createdAt: string;
}

export async function getComments(project: string, id: number): Promise<AzureComment[]> {
  const data = await call<{
    comments: Array<{
      id: number;
      text: string;
      createdDate: string;
      createdBy?: { displayName?: string };
    }>;
  }>(
    `${config.azure.orgUrl}/${enc(project)}/_apis/wit/workItems/${id}/comments?$top=200&api-version=${API_PREVIEW}`,
  );

  return (data.comments ?? [])
    .map((c) => ({
      id: c.id,
      author: c.createdBy?.displayName ?? 'Desconhecido',
      text: c.text,
      createdAt: c.createdDate,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function addComment(project: string, id: number, text: string): Promise<AzureComment> {
  const data = await call<{
    id: number;
    text: string;
    createdDate: string;
    createdBy?: { displayName?: string };
  }>(
    `${config.azure.orgUrl}/${enc(project)}/_apis/wit/workItems/${id}/comments?api-version=${API_PREVIEW}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    },
  );

  return {
    id: data.id,
    author: data.createdBy?.displayName ?? 'Desconhecido',
    text: data.text,
    createdAt: data.createdDate,
  };
}

/** Atualiza campos via JSON Patch. Chaves sao nomes de referencia do Azure. */
export async function updateWorkItem(
  project: string,
  id: number,
  fields: Record<string, unknown>,
): Promise<AzureWorkItem> {
  const ops = Object.entries(fields).map(([path, value]) => ({
    op: 'add' as const,
    path: `/fields/${path}`,
    value,
  }));

  if (ops.length === 0) return getWorkItem(project, id);

  const data = await call<{ id: number; fields: Fields }>(
    `${config.azure.orgUrl}/${enc(project)}/_apis/wit/workitems/${id}?api-version=${API}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json-patch+json' },
      body: JSON.stringify(ops),
    },
  );

  return mapWorkItem(project, data.id, data.fields);
}

/** Grava o valor estimado no campo de esforco correto para o tipo do item. */
export async function writeEffort(
  project: string,
  id: number,
  workItemType: string,
  value: number,
): Promise<AzureWorkItem> {
  return updateWorkItem(project, id, { [effortFieldFor(workItemType)]: value });
}
