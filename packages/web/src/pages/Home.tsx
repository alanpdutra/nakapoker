import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { api, ApiError, type AppConfig, type SessionSummary } from '../lib/api';
import { loadIdentity } from '../lib/room';
import { dateTime } from '../lib/format';
import { Shell, NavLinks } from '../components/Shell';
import { Badge, Button, EmptyState, Field, Input, Panel, Spinner } from '../components/ui';

export function Home() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [name, setName] = useState(loadIdentity()?.name ?? '');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [config, setConfig] = useState<AppConfig | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);

  useEffect(() => {
    void api.config().then(setConfig).catch(() => setConfig(null));
    void api.sessions().then(setSessions).catch(() => setSessions([]));
  }, []);

  async function enter(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!clean || !name.trim()) return;

    setChecking(true);
    setError(null);
    try {
      // Confere a sala antes de navegar: erro aqui e mais claro que na mesa.
      await api.sessionByCode(clean);
      sessionStorage.setItem('nalapoker.pendingName', name.trim());
      navigate(`/sala/${clean}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível verificar a sala.');
    } finally {
      setChecking(false);
    }
  }

  const active = sessions?.filter((s) => s.status !== 'finished') ?? [];
  const finished = sessions?.filter((s) => s.status === 'finished') ?? [];

  return (
    <Shell header={<NavLinks />}>
      <div className="grid gap-7 lg:grid-cols-[1fr_380px]">
        <div className="space-y-7">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            <h1 className="text-3xl font-bold tracking-tight text-ink-100">
              Planning Poker do time, em tempo real
            </h1>
            <p className="mt-2 max-w-xl text-sm text-ink-300">
              Traga os PBIs e Bugs da sprint direto do Azure DevOps, estime em conjunto e
              devolva o effort para o board sem sair da reunião.
            </p>
          </motion.div>

          {config && !config.azureConfigured && (
            <div className="rounded-xl border border-warn/40 bg-warn/10 px-5 py-4 text-sm text-warn">
              <strong className="font-semibold">Azure DevOps não configurado.</strong> Preencha
              <code className="mx-1 rounded bg-felt-900/60 px-1.5 py-0.5 text-xs">AZURE_ORG_URL</code>
              e
              <code className="mx-1 rounded bg-felt-900/60 px-1.5 py-0.5 text-xs">AZURE_PAT</code>
              no arquivo <code className="text-xs">.env</code> e reinicie o servidor. Sem isso
              você ainda pode criar sessões adicionando os itens manualmente.
            </div>
          )}

          <Panel
            title="Sessões em andamento"
            subtitle={active.length ? `${active.length} sala(s) aberta(s)` : undefined}
            actions={
              <Link to="/nova">
                <Button size="sm">Nova sessão</Button>
              </Link>
            }
          >
            {sessions === null ? (
              <div className="grid place-items-center py-12 text-ink-500">
                <Spinner />
              </div>
            ) : active.length === 0 ? (
              <EmptyState
                icon="🎴"
                title="Nenhuma sessão aberta"
                description="Crie uma sessão, escolha a sprint no Azure e compartilhe o código com o time."
              />
            ) : (
              <ul className="divide-y divide-felt-700">
                {active.map((s) => (
                  <li key={s.id}>
                    <Link
                      to={`/sala/${s.code}`}
                      className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-felt-850/60"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-ink-100">{s.name}</span>
                          <Badge tone={s.status === 'running' ? 'good' : 'accent'}>
                            {s.status === 'running' ? 'em andamento' : 'aguardando'}
                          </Badge>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-ink-500">
                          {s.teamName}
                          {s.sprintName ? ` · ${s.sprintName}` : ''} ·{' '}
                          {s.itemsEstimated}/{s.itemsTotal} itens estimados
                        </p>
                      </div>
                      <span className="shrink-0 rounded-lg bg-felt-800 px-2.5 py-1 font-mono text-sm font-bold tracking-widest text-accent-soft">
                        {s.code}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Sessões encerradas" subtitle="Relatórios disponíveis">
            {finished.length === 0 ? (
              <EmptyState title="Nada por aqui ainda" description="As sessões encerradas aparecem aqui com o relatório completo." />
            ) : (
              <ul className="divide-y divide-felt-700">
                {finished.slice(0, 12).map((s) => (
                  <li key={s.id}>
                    <Link
                      to={`/relatorio/${s.id}`}
                      className="flex items-center justify-between gap-4 px-5 py-3 transition-colors hover:bg-felt-850/60"
                    >
                      <div className="min-w-0">
                        <span className="block truncate text-sm text-ink-100">{s.name}</span>
                        <span className="text-xs text-ink-500">
                          {s.teamName}
                          {s.sprintName ? ` · ${s.sprintName}` : ''} · {dateTime(s.endedAt)}
                        </span>
                      </div>
                      <Badge>{s.itemsEstimated} itens</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <Panel title="Entrar em uma sala">
            <form onSubmit={enter} className="space-y-4 px-5 py-5">
              <Field label="Seu nome" hint="É como o time vai te ver na mesa.">
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Alan Dutra"
                  maxLength={40}
                  autoComplete="name"
                  required
                />
              </Field>

              <Field label="Código da sala" error={error}>
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="ABC123"
                  maxLength={6}
                  autoCapitalize="characters"
                  autoComplete="off"
                  className="text-center font-mono text-xl tracking-[0.4em]"
                  required
                />
              </Field>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={checking}
                disabled={!code.trim() || !name.trim()}
              >
                Entrar na mesa
              </Button>
            </form>
          </Panel>

          <div className="rounded-2xl border border-felt-700 bg-felt-900/40 px-5 py-4">
            <h3 className="text-xs font-semibold text-ink-300">Como funciona</h3>
            <ol className="mt-2.5 space-y-2 text-xs text-ink-500">
              <li><strong className="text-ink-300">1.</strong> O Scrum Master cria a sessão escolhendo time e sprint.</li>
              <li><strong className="text-ink-300">2.</strong> O time entra com o código e vota às cegas.</li>
              <li><strong className="text-ink-300">3.</strong> O SM revela; consenso comemora, divergência abre discussão.</li>
              <li><strong className="text-ink-300">4.</strong> O valor fechado vai para o Effort no Azure.</li>
              <li><strong className="text-ink-300">5.</strong> No fim sai o relatório completo da sessão.</li>
            </ol>
          </div>
        </div>
      </div>
    </Shell>
  );
}
