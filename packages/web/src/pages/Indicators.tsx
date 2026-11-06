import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { api, type PersonTrend, type TrendPoint } from '../lib/api';
import { dateOnly, number, percent, shortDuration } from '../lib/format';
import { NavLinks, Shell } from '../components/Shell';
import { Badge, EmptyState, Panel, Select, Spinner, cx } from '../components/ui';

/**
 * Paleta categorica validada contra o fundo #0e1620 em modo escuro
 * (banda de luminosidade, croma, separacao para daltonismo e contraste).
 * A ordem e fixa: a serie mantem a cor mesmo quando o filtro muda.
 */
const SERIES = {
  cohesion: '#6366f1',
  firstRound: '#059669',
};

const AXIS = { stroke: '#7e93aa', fontSize: 11 };
const GRID = '#1e2c3c';

export function Indicators() {
  const [teams, setTeams] = useState<string[]>([]);
  const [team, setTeam] = useState('');
  const [trends, setTrends] = useState<TrendPoint[] | null>(null);
  const [people, setPeople] = useState<PersonTrend[] | null>(null);

  useEffect(() => {
    void api.knownTeams().then(setTeams).catch(() => setTeams([]));
  }, []);

  useEffect(() => {
    setTrends(null);
    setPeople(null);
    const t = team || undefined;
    void api.trends(t).then(setTrends).catch(() => setTrends([]));
    void api.people(t).then(setPeople).catch(() => setPeople([]));
  }, [team]);

  const chartData = useMemo(
    () =>
      (trends ?? []).map((t) => ({
        label: t.sprintName ?? t.name,
        sessionId: t.sessionId,
        coesao: t.cohesionScore === null ? null : Math.round(t.cohesionScore * 100),
        primeira:
          t.firstRoundConsensusRate === null ? null : Math.round(t.firstRoundConsensusRate * 100),
        pontos: t.pointsTotal,
        rodadas: t.avgRoundsPerItem,
        itens: t.itemsEstimated,
      })),
    [trends],
  );

  const loading = trends === null || people === null;
  const empty = !loading && trends.length === 0;

  return (
    <Shell
      wide
      header={
        <div className="flex items-center gap-3">
          <NavLinks />
          <Select
            value={team}
            onChange={(e) => setTeam(e.target.value)}
            className="w-52"
            aria-label="Filtrar por time"
          >
            <option value="">Todos os times</option>
            {teams.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </Select>
        </div>
      }
    >
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-ink-100">Indicadores de estimativa</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-500">
          Sessões encerradas, da mais antiga para a mais recente. A leitura útil aqui é a
          tendência: um time que amadurece as estimativas sobe a coesão e reduz o número de
          rodadas por item.
        </p>
      </header>

      {loading ? (
        <div className="grid place-items-center py-32 text-ink-500">
          <Spinner />
        </div>
      ) : empty ? (
        <EmptyState
          icon="📈"
          title="Ainda não há sessões encerradas"
          description="Os indicadores aparecem depois que a primeira sessão for encerrada e o relatório gerado."
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-2">
            <Panel
              title="Coesão do time por sessão"
              subtitle="Quanto mais alto, mais próximas foram as cartas"
            >
              <div className="px-3 py-4">
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={chartData} margin={{ top: 8, right: 20, bottom: 4, left: -12 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} />
                    <YAxis
                      domain={[0, 100]}
                      unit="%"
                      tick={AXIS}
                      tickLine={false}
                      axisLine={false}
                      width={52}
                    />
                    <Tooltip content={<ChartTooltip suffix="%" />} />
                    <Legend
                      wrapperStyle={{ fontSize: 11, color: '#b6c6d8', paddingTop: 8 }}
                      iconType="plainline"
                    />
                    <Line
                      name="Coesão"
                      type="monotone"
                      dataKey="coesao"
                      stroke={SERIES.cohesion}
                      strokeWidth={2}
                      dot={{ r: 4, strokeWidth: 0, fill: SERIES.cohesion }}
                      activeDot={{ r: 6, stroke: '#0e1620', strokeWidth: 2 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                    <Line
                      name="Consenso na 1ª rodada"
                      type="monotone"
                      dataKey="primeira"
                      stroke={SERIES.firstRound}
                      strokeWidth={2}
                      strokeDasharray="5 3"
                      dot={{ r: 4, strokeWidth: 0, fill: SERIES.firstRound }}
                      activeDot={{ r: 6, stroke: '#0e1620', strokeWidth: 2 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Pontos estimados por sessão" subtitle="Soma do effort fechado">
              <div className="px-3 py-4">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={chartData} margin={{ top: 8, right: 20, bottom: 4, left: -12 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} width={40} />
                    <Tooltip cursor={{ fill: 'rgba(99,102,241,0.08)' }} content={<ChartTooltip />} />
                    <Bar
                      name="Pontos"
                      dataKey="pontos"
                      fill={SERIES.cohesion}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={44}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <Panel
            title="Rodadas necessárias por item"
            subtitle="Cair para perto de 1 significa que o time está lendo os itens da mesma forma"
          >
            <div className="px-3 py-4">
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={chartData} margin={{ top: 8, right: 20, bottom: 4, left: -12 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} />
                  <YAxis domain={[1, 'auto']} tick={AXIS} tickLine={false} axisLine={false} width={40} />
                  <Tooltip content={<ChartTooltip />} />
                  <Line
                    name="Rodadas por item"
                    type="monotone"
                    dataKey="rodadas"
                    stroke={SERIES.cohesion}
                    strokeWidth={2}
                    dot={{ r: 4, strokeWidth: 0, fill: SERIES.cohesion }}
                    activeDot={{ r: 6, stroke: '#0e1620', strokeWidth: 2 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
            {/* Tabela: a mesma informacao dos graficos, legivel sem cor */}
            <Panel title="Sessões" subtitle="Os mesmos números dos gráficos, em tabela">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-felt-700 text-left text-[10px] tracking-wide text-ink-500 uppercase">
                      <th className="px-4 py-2.5 font-medium">Sessão</th>
                      <th className="px-2 py-2.5 text-right font-medium">Itens</th>
                      <th className="px-2 py-2.5 text-right font-medium">Pontos</th>
                      <th className="px-2 py-2.5 text-right font-medium">Coesão</th>
                      <th className="px-4 py-2.5 text-right font-medium">Rodadas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-felt-700">
                    {[...(trends ?? [])].reverse().map((t) => (
                      <tr key={t.sessionId} className="hover:bg-felt-850/50">
                        <td className="px-4 py-2.5">
                          <Link
                            to={`/relatorio/${t.sessionId}`}
                            className="block font-medium text-ink-100 hover:text-accent-soft"
                          >
                            {t.sprintName ?? t.name}
                          </Link>
                          <span className="text-[10px] text-ink-500">
                            {t.teamName} · {dateOnly(t.endedAt)} · {t.participants} pessoas
                          </span>
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-ink-300">
                          {t.itemsEstimated}
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-ink-100">
                          {number(t.pointsTotal, 1)}
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums">
                          <CohesionCell value={t.cohesionScore} />
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-ink-300">
                          {number(t.avgRoundsPerItem, 2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            <Panel
              title="Perfil de estimativa por pessoa"
              subtitle="Consolidado das sessões do filtro atual"
            >
              {people && people.length > 0 ? (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-felt-700 text-left text-[10px] tracking-wide text-ink-500 uppercase">
                          <th className="px-4 py-2.5 font-medium">Pessoa</th>
                          <th className="px-2 py-2.5 text-right font-medium">Sessões</th>
                          <th className="px-2 py-2.5 text-right font-medium">Votos</th>
                          <th className="px-2 py-2.5 text-right font-medium">Tempo</th>
                          <th className="px-4 py-2.5 text-right font-medium">Viés</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-felt-700">
                        {people.map((p) => (
                          <tr key={p.name} className="hover:bg-felt-850/50">
                            <td className="px-4 py-2.5">
                              <span className="block font-medium text-ink-100">{p.name}</span>
                              <span className="text-[10px] text-ink-500">
                                {percent(p.alignmentRate)} na mediana ·{' '}
                                {percent(p.avgPresencePct)} de presença
                              </span>
                            </td>
                            <td className="px-2 py-2.5 text-right tabular-nums text-ink-300">
                              {p.sessions}
                            </td>
                            <td className="px-2 py-2.5 text-right tabular-nums text-ink-300">
                              {p.totalVotes}
                            </td>
                            <td className="px-2 py-2.5 text-right tabular-nums text-ink-300">
                              {shortDuration(p.avgMsToVote)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <BiasBadge bias={p.estimationBias} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="border-t border-felt-700 px-4 py-2.5 text-[11px] text-ink-500">
                    Viés próximo de zero significa que a pessoa vota junto do time. Valores
                    consistentemente altos ou baixos costumam indicar contexto diferente sobre o
                    item — vale ouvir essa pessoa primeiro na próxima divergência.
                  </p>
                </>
              ) : (
                <EmptyState title="Sem dados de participantes" />
              )}
            </Panel>
          </div>
        </div>
      )}
    </Shell>
  );
}

// ---------------------------------------------------------------------------

interface TooltipEntry {
  name?: string;
  value?: number | string | null;
  color?: string;
  dataKey?: string | number;
}

function ChartTooltip({
  active, payload, label, suffix = '',
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string;
  suffix?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-felt-600 bg-felt-850 px-3 py-2 shadow-xl">
      <p className="mb-1 text-[11px] font-medium text-ink-100">{label}</p>
      {payload.map((entry) => (
        <p key={String(entry.dataKey)} className="flex items-center gap-2 text-[11px]">
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-full"
            style={{ background: entry.color }}
          />
          <span className="text-ink-300">{entry.name}</span>
          <strong className="ml-auto tabular-nums text-ink-100">
            {entry.value === null || entry.value === undefined
              ? '—'
              : `${typeof entry.value === 'number' ? entry.value.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : entry.value}${suffix}`}
          </strong>
        </p>
      ))}
    </div>
  );
}

function CohesionCell({ value }: { value: number | null }) {
  if (value === null) return <span className="text-ink-500">—</span>;
  const tone = value >= 0.85 ? 'text-good' : value >= 0.65 ? 'text-warn' : 'text-bad';
  return <span className={cx('font-semibold', tone)}>{percent(value)}</span>;
}

function BiasBadge({ bias }: { bias: number | null }) {
  if (bias === null) return <span className="text-ink-500">—</span>;
  const abs = Math.abs(bias);
  const tone = abs < 0.3 ? 'good' : abs < 0.8 ? 'warn' : 'bad';
  const label =
    abs < 0.3 ? 'alinhado' : bias > 0 ? 'estima acima' : 'estima abaixo';
  return (
    <Badge tone={tone}>
      {bias > 0 ? '+' : ''}
      {bias.toFixed(2).replace('.', ',')} · {label}
    </Badge>
  );
}
