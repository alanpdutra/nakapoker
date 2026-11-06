import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  api, ApiError,
  type AppConfig, type AzureIteration, type AzureProject,
  type AzureTeam, type AzureWorkItem,
} from '../lib/api';
import { saveIdentity } from '../lib/room';
import { dateOnly } from '../lib/format';
import { Shell, NavLinks } from '../components/Shell';
import { Badge, Button, EmptyState, Field, Input, Panel, Select, Spinner, cx } from '../components/ui';

const ITEM_TYPES = ['Product Backlog Item', 'User Story', 'Bug', 'Task', 'Feature'];

interface ManualItem {
  key: string;
  type: string;
  title: string;
}

export function NewSession() {
  const navigate = useNavigate();

  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);

  // Selecao no Azure
  const [projects, setProjects] = useState<AzureProject[]>([]);
  const [teams, setTeams] = useState<AzureTeam[]>([]);
  const [iterations, setIterations] = useState<AzureIteration[]>([]);
  const [workItems, setWorkItems] = useState<AzureWorkItem[]>([]);

  const [project, setProject] = useState('');
  const [team, setTeam] = useState('');
  const [iterationPath, setIterationPath] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [typeFilter, setTypeFilter] = useState<Set<string>>(
    new Set(['Product Backlog Item', 'Bug', 'User Story']),
  );

  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Modo manual
  const [manualMode, setManualMode] = useState(false);
  const [manualItems, setManualItems] = useState<ManualItem[]>([]);
  const [manualTitle, setManualTitle] = useState('');
  const [manualType, setManualType] = useState(ITEM_TYPES[0]);

  // Configuracao da sessao
  const [sessionName, setSessionName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [deckId, setDeckId] = useState('fibonacci');
  const [autoReveal, setAutoReveal] = useState(false);
  const [smPassword, setSmPassword] = useState('');
  const [smName, setSmName] = useState('');
  const [creating, setCreating] = useState(false);

  // -- carregamento em cascata ---------------------------------------------

  useEffect(() => {
    void (async () => {
      try {
        const cfg = await api.config();
        setConfig(cfg);
        if (!cfg.azureConfigured) setManualMode(true);
        else {
          setLoading('projetos');
          const list = await api.projects();
          setProjects(list);
          const preferred = cfg.azureDefaultProject && list.find((p) => p.name === cfg.azureDefaultProject);
          if (preferred) setProject(preferred.name);
        }
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Falha ao carregar a configuração.');
        setManualMode(true);
      } finally {
        setLoading(null);
        setLoadingConfig(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!project) {
      setTeams([]);
      return;
    }
    setTeam('');
    setIterations([]);
    setIterationPath('');
    setWorkItems([]);
    void (async () => {
      setLoading('times');
      setError(null);
      try {
        const list = await api.teams(project);
        setTeams(list);
        if (list.length === 1) setTeam(list[0].name);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Falha ao carregar os times.');
      } finally {
        setLoading(null);
      }
    })();
  }, [project]);

  useEffect(() => {
    if (!project || !team) {
      setIterations([]);
      return;
    }
    setIterationPath('');
    setWorkItems([]);
    void (async () => {
      setLoading('sprints');
      setError(null);
      try {
        const list = await api.iterations(project, team);
        setIterations(list);
        // A sprint corrente e quase sempre a que se quer estimar.
        const current = list.find((i) => i.timeFrame === 'current');
        if (current) setIterationPath(current.path);
        if (!teamName) setTeamName(team);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Falha ao carregar as sprints.');
      } finally {
        setLoading(null);
      }
    })();
    // teamName fora das dependencias de proposito: so serve de valor inicial.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, team]);

  const loadItems = useCallback(async () => {
    if (!project || !iterationPath) return;
    setLoading('itens');
    setError(null);
    try {
      const list = await api.sprintItems(project, iterationPath, [...typeFilter]);
      setWorkItems(list);
      setSelected(new Set(list.map((i) => i.azureId)));

      const sprint = iterations.find((i) => i.path === iterationPath);
      if (sprint && !sessionName) setSessionName(`Planning ${sprint.name}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Falha ao carregar os itens da sprint.');
    } finally {
      setLoading(null);
    }
  }, [project, iterationPath, typeFilter, iterations, sessionName]);

  useEffect(() => {
    if (iterationPath) void loadItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iterationPath]);

  // -- itens escolhidos -----------------------------------------------------

  const chosenAzureItems = useMemo(
    () => workItems.filter((w) => selected.has(w.azureId)),
    [workItems, selected],
  );

  const itemCount = manualMode ? manualItems.length : chosenAzureItems.length;
  const sprint = iterations.find((i) => i.path === iterationPath);

  const canCreate =
    sessionName.trim().length > 0 &&
    teamName.trim().length > 0 &&
    smName.trim().length > 0 &&
    itemCount > 0 &&
    (!config?.requiresScrumMasterPassword || smPassword.length > 0);

  function toggle(id: number): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleType(type: string): void {
    setTypeFilter((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  }

  function addManual(): void {
    const title = manualTitle.trim();
    if (!title) return;
    setManualItems((prev) => [
      ...prev,
      { key: `${Date.now()}-${prev.length}`, type: manualType, title },
    ]);
    setManualTitle('');
  }

  async function create(): Promise<void> {
    setCreating(true);
    setError(null);
    try {
      const items = manualMode
        ? manualItems.map((m) => ({
            azureId: null, type: m.type, title: m.title, state: '',
            description: null, acceptanceCriteria: null, reproSteps: null,
            assignedTo: null, areaPath: null, iterationPath: null,
            priority: null, severity: null, tags: [], effort: null, url: null,
          }))
        : chosenAzureItems.map((w) => ({
            azureId: w.azureId, type: w.type, title: w.title, state: w.state,
            description: w.description, acceptanceCriteria: w.acceptanceCriteria,
            reproSteps: w.reproSteps, assignedTo: w.assignedTo, areaPath: w.areaPath,
            iterationPath: w.iterationPath, priority: w.priority, severity: w.severity,
            tags: w.tags, effort: w.effort, url: w.url,
          }));

      const { code } = await api.createSession({
        name: sessionName.trim(),
        teamName: teamName.trim(),
        azureProject: manualMode ? null : project || null,
        azureTeam: manualMode ? null : team || null,
        sprintName: manualMode ? null : (sprint?.name ?? null),
        sprintPath: manualMode ? null : (iterationPath || null),
        deckId,
        autoReveal,
        scrumMasterPassword: smPassword || undefined,
        items,
      });

      // Ja entramos na sala como Scrum Master, sem passar pela tela de entrada.
      saveIdentity({
        code,
        name: smName.trim(),
        role: 'scrum_master',
        scrumMasterPassword: smPassword || undefined,
      });
      sessionStorage.setItem('nalapoker.pendingName', smName.trim());
      navigate(`/sala/${code}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Falha ao criar a sessão.');
    } finally {
      setCreating(false);
    }
  }

  if (loadingConfig) {
    return (
      <Shell header={<NavLinks />}>
        <div className="grid place-items-center py-32 text-ink-500">
          <Spinner />
        </div>
      </Shell>
    );
  }

  return (
    <Shell header={<NavLinks />}>
      <h1 className="text-2xl font-bold text-ink-100">Nova sessão de Planning Poker</h1>
      <p className="mt-1 text-sm text-ink-500">
        Escolha a sprint no Azure DevOps e selecione os itens que vão para a mesa.
      </p>

      {error && (
        <div className="mt-5 rounded-xl border border-bad/40 bg-bad/10 px-5 py-3.5 text-sm text-bad">
          {error}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
        <div className="space-y-6">
          {/* Origem dos itens */}
          <Panel
            title="Itens para estimar"
            subtitle={
              manualMode
                ? 'Adicionando manualmente'
                : 'Direto da sprint no Azure DevOps'
            }
            actions={
              config?.azureConfigured && (
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => setManualMode((m) => !m)}
                >
                  {manualMode ? 'Buscar no Azure' : 'Adicionar manualmente'}
                </Button>
              )
            }
          >
            {manualMode ? (
              <div className="space-y-4 px-5 py-5">
                <div className="flex gap-2">
                  <Select
                    value={manualType}
                    onChange={(e) => setManualType(e.target.value)}
                    className="w-52"
                  >
                    {ITEM_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </Select>
                  <Input
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addManual();
                      }
                    }}
                    placeholder="Título do item"
                  />
                  <Button variant="ghost" onClick={addManual} disabled={!manualTitle.trim()}>
                    Adicionar
                  </Button>
                </div>

                {manualItems.length === 0 ? (
                  <EmptyState title="Nenhum item adicionado" description="Digite o título e pressione Enter." />
                ) : (
                  <ul className="divide-y divide-felt-700 rounded-xl border border-felt-700">
                    {manualItems.map((m, i) => (
                      <li key={m.key} className="flex items-center gap-3 px-3.5 py-2.5">
                        <span className="w-6 text-xs text-ink-500">{i + 1}</span>
                        <Badge tone={m.type === 'Bug' ? 'bad' : 'accent'}>{m.type}</Badge>
                        <span className="flex-1 truncate text-sm text-ink-100">{m.title}</span>
                        <button
                          type="button"
                          onClick={() => setManualItems((prev) => prev.filter((x) => x.key !== m.key))}
                          className="text-xs text-ink-500 hover:text-bad"
                        >
                          remover
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="space-y-4 px-5 py-5">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Projeto">
                    <Select
                      value={project}
                      onChange={(e) => setProject(e.target.value)}
                      disabled={loading === 'projetos'}
                    >
                      <option value="">Selecione…</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.name}>{p.name}</option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Time">
                    <Select
                      value={team}
                      onChange={(e) => setTeam(e.target.value)}
                      disabled={!project || loading === 'times'}
                    >
                      <option value="">Selecione…</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.name}>{t.name}</option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Sprint">
                    <Select
                      value={iterationPath}
                      onChange={(e) => setIterationPath(e.target.value)}
                      disabled={!team || loading === 'sprints'}
                    >
                      <option value="">Selecione…</option>
                      {iterations.map((i) => (
                        <option key={i.id} value={i.path}>
                          {i.name}
                          {i.timeFrame === 'current' ? ' (atual)' : ''}
                          {i.startDate ? ` — ${dateOnly(i.startDate)}` : ''}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-ink-500">Tipos:</span>
                  {ITEM_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleType(t)}
                      className={cx(
                        'rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors',
                        typeFilter.has(t)
                          ? 'border-accent/40 bg-accent/15 text-accent-soft'
                          : 'border-felt-700 bg-felt-800 text-ink-500 hover:text-ink-300',
                      )}
                    >
                      {t}
                    </button>
                  ))}
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() => void loadItems()}
                    disabled={!iterationPath || loading === 'itens'}
                  >
                    Recarregar
                  </Button>
                </div>

                {loading === 'itens' ? (
                  <div className="grid place-items-center py-12 text-ink-500">
                    <Spinner />
                    <p className="mt-3 text-xs">Buscando itens da sprint…</p>
                  </div>
                ) : workItems.length === 0 ? (
                  <EmptyState
                    icon="📋"
                    title={iterationPath ? 'Nenhum item nesta sprint' : 'Escolha uma sprint'}
                    description={
                      iterationPath
                        ? 'Verifique os filtros de tipo ou se os itens estão atribuídos à iteração.'
                        : 'Selecione projeto, time e sprint para carregar o backlog.'
                    }
                  />
                ) : (
                  <>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-500">
                        {selected.size} de {workItems.length} selecionados
                      </span>
                      <div className="flex gap-3">
                        <button
                          type="button"
                          className="text-accent-soft hover:underline"
                          onClick={() => setSelected(new Set(workItems.map((w) => w.azureId)))}
                        >
                          Todos
                        </button>
                        <button
                          type="button"
                          className="text-ink-500 hover:underline"
                          onClick={() => setSelected(new Set())}
                        >
                          Nenhum
                        </button>
                      </div>
                    </div>

                    <ul className="max-h-[26rem] divide-y divide-felt-700 overflow-y-auto rounded-xl border border-felt-700">
                      {workItems.map((w) => (
                        <li key={w.azureId}>
                          <label
                            className={cx(
                              'flex cursor-pointer items-center gap-3 px-3.5 py-2.5 transition-colors',
                              selected.has(w.azureId) ? 'bg-accent/5' : 'hover:bg-felt-850/60',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={selected.has(w.azureId)}
                              onChange={() => toggle(w.azureId)}
                              className="size-4 accent-[#6366f1]"
                            />
                            <Badge tone={w.type.toLowerCase() === 'bug' ? 'bad' : 'accent'}>
                              {w.type === 'Product Backlog Item' ? 'PBI' : w.type}
                            </Badge>
                            <span className="font-mono text-[11px] text-ink-500">#{w.azureId}</span>
                            <span className="min-w-0 flex-1 truncate text-sm text-ink-100">
                              {w.title}
                            </span>
                            {w.effort !== null && <Badge tone="good">{w.effort}</Badge>}
                            {w.state && <Badge>{w.state}</Badge>}
                          </label>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </Panel>
        </div>

        {/* Configuracao */}
        <div className="space-y-5 lg:sticky lg:top-24">
          <Panel title="Configuração da sessão">
            <div className="space-y-4 px-5 py-5">
              <Field label="Nome da sessão">
                <Input
                  value={sessionName}
                  onChange={(e) => setSessionName(e.target.value)}
                  placeholder="Planning Sprint 42"
                  maxLength={120}
                />
              </Field>

              <Field label="Time" hint="Usado para agrupar os indicadores entre sprints.">
                <Input
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Squad Nala"
                  maxLength={120}
                />
              </Field>

              <Field label="Seu nome (Scrum Master)">
                <Input
                  value={smName}
                  onChange={(e) => setSmName(e.target.value)}
                  placeholder="Alan Dutra"
                  maxLength={40}
                />
              </Field>

              <Field label="Baralho">
                <Select value={deckId} onChange={(e) => setDeckId(e.target.value)}>
                  {(config?.decks ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label} — {d.values.join(', ')}
                    </option>
                  ))}
                </Select>
              </Field>

              {config?.requiresScrumMasterPassword && (
                <Field label="Senha de Scrum Master">
                  <Input
                    type="password"
                    value={smPassword}
                    onChange={(e) => setSmPassword(e.target.value)}
                    autoComplete="off"
                  />
                </Field>
              )}

              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-felt-700 bg-felt-850/50 px-3.5 py-3">
                <input
                  type="checkbox"
                  checked={autoReveal}
                  onChange={(e) => setAutoReveal(e.target.checked)}
                  className="mt-0.5 size-4 accent-[#6366f1]"
                />
                <span className="text-xs">
                  <span className="block font-medium text-ink-100">Revelar automaticamente</span>
                  <span className="text-ink-500">
                    As cartas viram sozinhas quando todos votarem.
                  </span>
                </span>
              </label>

              <div className="rounded-lg border border-felt-700 bg-felt-850/50 px-3.5 py-2.5 text-xs text-ink-500">
                {itemCount === 0
                  ? 'Selecione ao menos um item para criar a sessão.'
                  : `${itemCount} item(ns) irão para a mesa.`}
              </div>

              <Button
                size="lg"
                className="w-full"
                loading={creating}
                disabled={!canCreate}
                onClick={() => void create()}
              >
                Criar sessão e abrir a mesa
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </Shell>
  );
}
