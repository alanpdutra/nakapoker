import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError, type SessionReportDto } from '../lib/api';
import { dateTime, duration, number, percent, shortDuration } from '../lib/format';
import { NavLinks, Shell } from '../components/Shell';
import { Badge, Button, EmptyState, Panel, Spinner, Stat, cx } from '../components/ui';

const OUTCOME_LABEL: Record<string, { label: string; tone: 'good' | 'accent' | 'bad' | 'warn' }> = {
  unanimous: { label: 'consenso', tone: 'good' },
  near: { label: 'quase', tone: 'accent' },
  diverged: { label: 'divergiu', tone: 'bad' },
  inconclusive: { label: 'sem número', tone: 'warn' },
};

export function Report() {
  const { sessionId = '' } = useParams();
  const [report, setReport] = useState<SessionReportDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .report(sessionId)
      .then(setReport)
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : 'Falha ao carregar o relatório.'),
      );
  }, [sessionId]);

  if (error) {
    return (
      <Shell header={<NavLinks />}>
        <EmptyState icon="📄" title="Relatório indisponível" description={error} />
      </Shell>
    );
  }

  if (!report) {
    return (
      <Shell header={<NavLinks />}>
        <div className="grid place-items-center py-32 text-ink-500">
          <Spinner />
        </div>
      </Shell>
    );
  }

  const { session, participants, items, indicators } = report;
  const cohesionTone =
    indicators.cohesionScore === null
      ? undefined
      : indicators.cohesionScore >= 0.85
        ? 'good'
        : indicators.cohesionScore >= 0.65
          ? 'warn'
          : 'bad';

  return (
    <Shell
      wide
      header={
        <div className="flex items-center gap-2">
          <NavLinks />
          <a href={api.csvUrl(session.id, 'votes')} download>
            <Button size="sm" variant="ghost">CSV de votos</Button>
          </a>
          <a href={api.csvUrl(session.id, 'participantes')} download>
            <Button size="sm" variant="ghost">CSV de participantes</Button>
          </a>
          <Button size="sm" onClick={() => window.print()}>Imprimir / PDF</Button>
        </div>
      }
    >
      {/* Cabecalho */}
      <header className="mb-7">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={session.status === 'finished' ? 'good' : 'warn'}>
            {session.status === 'finished' ? 'encerrada' : 'em andamento'}
          </Badge>
          <span className="font-mono text-xs text-ink-500">{session.code}</span>
        </div>
        <h1 className="mt-2 text-3xl font-bold text-ink-100">{session.name}</h1>
        <p className="mt-1 text-sm text-ink-300">
          <strong className="text-ink-100">{session.teamName}</strong>
          {session.sprintName && ` · ${session.sprintName}`}
          {session.azureProject && ` · ${session.azureProject}`}
        </p>
        <p className="mt-0.5 text-xs text-ink-500">
          Início {dateTime(session.startedAt ?? session.createdAt)} · Fim{' '}
          {dateTime(session.endedAt)} · Duração {duration(session.durationMs)}
        </p>
      </header>

      {/* Indicadores */}
      <div className="mb-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Itens estimados"
          value={`${indicators.itemsEstimated}/${indicators.itemsTotal}`}
          hint={indicators.itemsSkipped > 0 ? `${indicators.itemsSkipped} pulado(s)` : undefined}
        />
        <Stat label="Pontos totais" value={number(indicators.pointsTotal, 1)} />
        <Stat
          label="Coesão do time"
          value={percent(indicators.cohesionScore)}
          tone={cohesionTone}
          hint="média de proximidade das cartas"
        />
        <Stat
          label="Consenso de primeira"
          value={percent(indicators.firstRoundConsensusRate)}
          hint="itens fechados na 1ª rodada"
        />
        <Stat
          label="Rodadas por item"
          value={number(indicators.avgRoundsPerItem, 2)}
          hint="média"
        />
        <Stat
          label="Distância média"
          value={number(indicators.avgSpread, 2)}
          hint="cartas de diferença por rodada"
        />
        <Stat label="Tempo médio de voto" value={shortDuration(indicators.avgMsToVote)} />
        <Stat
          label="Discussão por item"
          value={duration(indicators.avgDiscussionMsPerItem)}
          hint="média"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_420px] xl:items-start">
        {/* Itens e rodadas */}
        <Panel title="Itens e votações" subtitle="Todas as rodadas, com o voto de cada pessoa">
          {items.length === 0 ? (
            <EmptyState title="Nenhum item nesta sessão" />
          ) : (
            <ul className="divide-y divide-felt-700">
              {items.map((item) => (
                <li key={item.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={item.type.toLowerCase() === 'bug' ? 'bad' : 'accent'}>
                          {item.type}
                        </Badge>
                        {item.azureId &&
                          (item.url ? (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-xs text-accent-soft hover:underline"
                            >
                              #{item.azureId}
                            </a>
                          ) : (
                            <span className="font-mono text-xs text-ink-500">#{item.azureId}</span>
                          ))}
                        {item.status === 'skipped' && <Badge tone="warn">pulado</Badge>}
                      </div>
                      <p className="mt-1 text-sm font-medium text-ink-100">{item.title}</p>
                      <p className="mt-0.5 text-[11px] text-ink-500">
                        {item.roundCount} {item.roundCount === 1 ? 'rodada' : 'rodadas'} ·
                        discussão {duration(item.discussionMs)}
                        {item.previousEffort !== null && ` · effort anterior ${item.previousEffort}`}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="block text-[10px] tracking-wide text-ink-500 uppercase">
                        final
                      </span>
                      <span
                        className={cx(
                          'text-2xl font-bold tabular-nums',
                          item.finalEffort === null ? 'text-ink-500' : 'text-good',
                        )}
                      >
                        {item.finalEffort ?? '—'}
                      </span>
                      {item.finalEffort !== null && (
                        <span className="block text-[10px] text-ink-500">
                          {item.syncedToAzure ? 'gravado no Azure' : 'somente local'}
                        </span>
                      )}
                    </div>
                  </div>

                  {item.rounds.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {item.rounds.map((round) => {
                        const meta = round.outcome ? OUTCOME_LABEL[round.outcome] : null;
                        return (
                          <div
                            key={round.roundNumber}
                            className="rounded-xl border border-felt-700 bg-felt-850/40 px-3.5 py-2.5 print-plain"
                          >
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <Badge>{round.roundNumber}ª rodada</Badge>
                              {meta && <Badge tone={meta.tone}>{meta.label}</Badge>}
                              {round.spread !== null && (
                                <span className="text-ink-500">distância {round.spread}</span>
                              )}
                              {round.median !== null && (
                                <span className="text-ink-500">mediana {round.median}</span>
                              )}
                              {round.durationMs !== null && (
                                <span className="ml-auto text-ink-500">
                                  {duration(round.durationMs)} até revelar
                                </span>
                              )}
                            </div>

                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {round.votes.map((v) => (
                                <span
                                  key={v.participantId}
                                  className="inline-flex items-baseline gap-1.5 rounded-md bg-felt-800 px-2 py-1 text-[11px] print-plain"
                                >
                                  <span className="text-ink-300">{v.name}</span>
                                  <strong className="text-sm text-ink-100">{v.value}</strong>
                                  <span className="text-ink-500">{shortDuration(v.msToVote)}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-6">
          {/* Participantes */}
          <Panel title="Participantes" subtitle="Presença, ritmo de voto e alinhamento">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-felt-700 text-left text-[10px] tracking-wide text-ink-500 uppercase">
                    <th className="px-4 py-2.5 font-medium">Pessoa</th>
                    <th className="px-2 py-2.5 text-right font-medium">Presença</th>
                    <th className="px-2 py-2.5 text-right font-medium">Votos</th>
                    <th className="px-2 py-2.5 text-right font-medium">Tempo médio</th>
                    <th className="px-4 py-2.5 text-right font-medium">Viés</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-felt-700">
                  {participants.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5">
                        <span className="block font-medium text-ink-100">{p.name}</span>
                        <span className="text-[10px] text-ink-500">
                          {p.role === 'scrum_master'
                            ? 'Scrum Master'
                            : p.role === 'observer'
                              ? 'Observador'
                              : 'Votante'}
                          {p.abstentions > 0 && ` · ${p.abstentions} sem votar`}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        <span className="block text-ink-100">{duration(p.presenceMs)}</span>
                        <span className="text-[10px] text-ink-500">{percent(p.presencePct)}</span>
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-ink-100">
                        {p.votesCast}
                        <span className="text-ink-500">/{p.roundsEligible}</span>
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        <span className="block text-ink-100">{shortDuration(p.avgMsToVote)}</span>
                        <span className="text-[10px] text-ink-500">
                          {shortDuration(p.fastestMsToVote)}–{shortDuration(p.slowestMsToVote)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        <BiasCell bias={p.estimationBias} />
                        <span className="block text-[10px] text-ink-500">
                          {percent(p.alignmentRate)} na mediana
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-felt-700 px-4 py-2.5 text-[11px] text-ink-500">
              <strong className="text-ink-300">Viés</strong>: distância média, em cartas do baralho,
              entre o voto da pessoa e a mediana do time. Positivo = estima acima; negativo = abaixo.
            </p>
          </Panel>

          {/* Itens mais divergentes */}
          {indicators.mostDivergent.length > 0 && (
            <Panel title="Onde o time menos concordou" subtitle="Candidatos a refinamento antes da próxima sprint">
              <ul className="divide-y divide-felt-700">
                {indicators.mostDivergent.map((d) => (
                  <li key={d.itemId} className="flex items-center gap-3 px-4 py-2.5">
                    <span
                      className={cx(
                        'grid size-8 shrink-0 place-items-center rounded-lg text-sm font-bold',
                        d.maxSpread >= 3
                          ? 'bg-bad/15 text-bad'
                          : d.maxSpread === 2
                            ? 'bg-warn/15 text-warn'
                            : 'bg-felt-800 text-ink-500',
                      )}
                      title={`${d.maxSpread} cartas de distância`}
                    >
                      {d.maxSpread}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-ink-100">{d.title}</p>
                      <p className="text-[10px] text-ink-500">
                        {d.azureId ? `#${d.azureId} · ` : ''}
                        {d.rounds} {d.rounds === 1 ? 'rodada' : 'rodadas'}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <div className="no-print rounded-2xl border border-felt-700 bg-felt-900/40 px-5 py-4 text-xs text-ink-500">
            Compare esta sessão com as anteriores em{' '}
            <Link to="/indicadores" className="text-accent-soft hover:underline">
              Indicadores
            </Link>
            .
          </div>
        </div>
      </div>
    </Shell>
  );
}

function BiasCell({ bias }: { bias: number | null }) {
  if (bias === null) return <span className="text-ink-500">—</span>;
  const tone = Math.abs(bias) < 0.4 ? 'text-good' : Math.abs(bias) < 1 ? 'text-warn' : 'text-bad';
  const sign = bias > 0 ? '+' : '';
  return (
    <span className={cx('font-semibold', tone)}>
      {sign}
      {bias.toFixed(2).replace('.', ',')}
    </span>
  );
}
