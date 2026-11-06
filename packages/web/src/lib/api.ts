/**
 * Cliente REST. Em desenvolvimento o Vite faz proxy de /api para o backend;
 * em producao o backend serve o front no mesmo host. VITE_API_URL cobre o
 * caso de front e backend hospedados separadamente.
 */
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message =
      (data as { error?: string })?.error ?? `Falha na requisicao (${res.status}).`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

export interface AppConfig {
  azureConfigured: boolean;
  azureOrgUrl: string | null;
  azureDefaultProject: string | null;
  requiresScrumMasterPassword: boolean;
  decks: Array<{ id: string; label: string; values: number[]; specials: string[] }>;
}

export interface AzureProject { id: string; name: string }
export interface AzureTeam { id: string; name: string }
export interface AzureIteration {
  id: string; name: string; path: string;
  startDate: string | null; finishDate: string | null;
  timeFrame: 'past' | 'current' | 'future' | null;
}
export interface AzureWorkItem {
  azureId: number; type: string; title: string; state: string;
  description: string | null; acceptanceCriteria: string | null; reproSteps: string | null;
  assignedTo: string | null; areaPath: string | null; iterationPath: string | null;
  priority: number | null; severity: string | null; tags: string[];
  effort: number | null; url: string | null;
}
export interface AzureWorkItemDetail extends AzureWorkItem {
  comments: Array<{ id: number; author: string; text: string; createdAt: string }>;
  effortField: string;
}

export interface SessionSummary {
  id: string; code: string; name: string; teamName: string;
  sprintName: string | null; status: string;
  createdAt: number; endedAt: number | null;
  itemsTotal: number; itemsEstimated: number;
}

export const api = {
  config: () => request<AppConfig>('/api/config'),

  projects: () => request<AzureProject[]>('/api/azure/projects'),
  teams: (project: string) =>
    request<AzureTeam[]>(`/api/azure/projects/${encodeURIComponent(project)}/teams`),
  iterations: (project: string, team: string) =>
    request<AzureIteration[]>(
      `/api/azure/projects/${encodeURIComponent(project)}/teams/${encodeURIComponent(team)}/iterations`,
    ),
  sprintItems: (project: string, iterationPath: string, types?: string[]) =>
    request<AzureWorkItem[]>(
      `/api/azure/projects/${encodeURIComponent(project)}/sprint-items` +
        `?iterationPath=${encodeURIComponent(iterationPath)}` +
        (types?.length ? `&types=${encodeURIComponent(types.join(','))}` : ''),
    ),
  workItem: (project: string, id: number) =>
    request<AzureWorkItemDetail>(
      `/api/azure/projects/${encodeURIComponent(project)}/workitems/${id}`,
    ),
  updateWorkItem: (project: string, id: number, fields: Record<string, unknown>) =>
    request<AzureWorkItemDetail>(
      `/api/azure/projects/${encodeURIComponent(project)}/workitems/${id}`,
      { method: 'PATCH', body: JSON.stringify(fields) },
    ),
  addComment: (project: string, id: number, text: string) =>
    request<{ id: number; author: string; text: string; createdAt: string }>(
      `/api/azure/projects/${encodeURIComponent(project)}/workitems/${id}/comments`,
      { method: 'POST', body: JSON.stringify({ text }) },
    ),

  createSession: (payload: unknown) =>
    request<{ id: string; code: string }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  sessionByCode: (code: string) =>
    request<SessionSummary & { deckId: string; itemCount: number }>(
      `/api/sessions/by-code/${encodeURIComponent(code)}`,
    ),
  sessions: (team?: string) =>
    request<SessionSummary[]>(`/api/sessions${team ? `?team=${encodeURIComponent(team)}` : ''}`),
  knownTeams: () => request<string[]>('/api/sessions/teams'),

  report: (sessionId: string) => request<SessionReportDto>(`/api/reports/${sessionId}`),
  trends: (team?: string) =>
    request<TrendPoint[]>(`/api/reports/trends${team ? `?team=${encodeURIComponent(team)}` : ''}`),
  people: (team?: string) =>
    request<PersonTrend[]>(`/api/reports/people${team ? `?team=${encodeURIComponent(team)}` : ''}`),

  csvUrl: (sessionId: string, kind: 'votes' | 'participantes') =>
    `${BASE}/api/reports/${sessionId}/${kind}.csv`,
};

// -- espelhos dos tipos do servidor -----------------------------------------

export interface SessionReportDto {
  session: {
    id: string; code: string; name: string; teamName: string;
    sprintName: string | null; azureProject: string | null; deckId: string;
    status: string; createdAt: number; startedAt: number | null;
    endedAt: number | null; durationMs: number;
  };
  participants: Array<{
    id: string; name: string; role: string;
    presenceMs: number; presencePct: number;
    votesCast: number; roundsEligible: number; abstentions: number;
    avgMsToVote: number | null; fastestMsToVote: number | null; slowestMsToVote: number | null;
    estimationBias: number | null; alignmentRate: number | null;
  }>;
  items: Array<{
    id: string; azureId: number | null; type: string; title: string; status: string;
    previousEffort: number | null; finalEffort: number | null; syncedToAzure: boolean;
    discussionMs: number; roundCount: number; url: string | null;
    rounds: Array<{
      roundNumber: number; startedAt: number; revealedAt: number | null;
      durationMs: number | null; outcome: string | null; spread: number | null;
      agreement: number | null; min: number | null; max: number | null;
      mean: number | null; median: number | null;
      votes: Array<{ participantId: string; name: string; value: string; msToVote: number }>;
    }>;
  }>;
  indicators: {
    itemsTotal: number; itemsEstimated: number; itemsSkipped: number; pointsTotal: number;
    consensusRate: number | null; firstRoundConsensusRate: number | null;
    avgRoundsPerItem: number | null; avgSpread: number | null; cohesionScore: number | null;
    avgMsToVote: number | null; avgDiscussionMsPerItem: number | null;
    mostDivergent: Array<{
      itemId: string; azureId: number | null; title: string; maxSpread: number; rounds: number;
    }>;
  };
}

export interface TrendPoint {
  sessionId: string; code: string; name: string; teamName: string;
  sprintName: string | null; endedAt: number | null;
  itemsEstimated: number; pointsTotal: number;
  cohesionScore: number | null; firstRoundConsensusRate: number | null;
  avgRoundsPerItem: number | null; avgMsToVote: number | null; participants: number;
}

export interface PersonTrend {
  name: string; sessions: number; totalVotes: number;
  avgMsToVote: number | null; estimationBias: number | null;
  alignmentRate: number | null; avgPresencePct: number | null;
}
