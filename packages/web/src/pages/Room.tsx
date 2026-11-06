import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  cardLabel, getDeck, type CardValue, type Role,
} from '@nalapoker/shared';
import { api, type AppConfig } from '../lib/api';
import { loadIdentity, useRoom } from '../lib/room';

import { Logo } from '../components/Shell';
import { ItemList } from '../components/ItemList';
import { ItemDetails } from '../components/ItemDetails';
import { AzureItemModal } from '../components/AzureItemModal';
import { PokerCard } from '../components/PokerCard';
import { Table } from '../components/Table';
import { ResultPanel } from '../components/ResultPanel';
import { RevealOverlay } from '../components/RevealOverlay';
import {
  Badge, Button, EmptyState, Field, Input, Panel, Select, Spinner, cx,
} from '../components/ui';

export function Room() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const room = useRoom();
  const { state } = room;

  const [config, setConfig] = useState<AppConfig | null>(null);
  const [azureModalOpen, setAzureModalOpen] = useState(false);

  useEffect(() => {
    void api.config().then(setConfig).catch(() => undefined);
  }, []);

  // Reentra automaticamente quando a identidade ja esta guardada nesta aba.
  useEffect(() => {
    if (state) return;
    const identity = loadIdentity();
    if (identity && identity.code === code.toUpperCase()) {
      void room.join(identity).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  if (!state) {
    return <JoinGate code={code.toUpperCase()} />;
  }

  const { session, participants, items, activeRound, roundHistory, me } = state;
  const isSm = me?.role === 'scrum_master';
  const activeItem = items.find((i) => i.id === session.activeItemId) ?? null;
  const deck = getDeck(session.deckId);

  const myVote = activeRound?.votes.find((v) => v.participantId === me?.id)?.value ?? null;
  const iVoted = activeRound?.votedParticipantIds.includes(me?.id ?? '') ?? false;

  const voters = participants.filter((p) => p.role !== 'observer' && p.connected);
  const votedCount = activeRound
    ? voters.filter((p) => activeRound.votedParticipantIds.includes(p.id)).length
    : 0;

  const canVote =
    me?.role !== 'observer' && activeRound?.status === 'voting' && session.status !== 'finished';

  async function handleAzureModalClose(changed: boolean): Promise<void> {
    setAzureModalOpen(false);
    // Fechar o modal reconcilia a mesa com o Azure para todos de uma vez.
    if (changed && activeItem) {
      await room.sm.refreshItem(activeItem.id);
      room.pushToast('success', 'Item recarregado do Azure para toda a sala.');
    }
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* Topo */}
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-felt-700 bg-felt-950/90 px-5 py-2.5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-4">
          <Logo />
          <div className="hidden min-w-0 border-l border-felt-700 pl-4 sm:block">
            <p className="truncate text-sm font-medium text-ink-100">{session.name}</p>
            <p className="truncate text-[11px] text-ink-500">
              {session.teamName}
              {session.sprintName ? ` · ${session.sprintName}` : ''}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <ConnectionDot connected={room.connected} />
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(window.location.href);
              room.pushToast('success', 'Link da sala copiado.');
            }}
            title="Copiar link da sala"
            className="rounded-lg bg-felt-800 px-3 py-1.5 font-mono text-sm font-bold tracking-widest text-accent-soft transition-colors hover:bg-felt-700"
          >
            {session.code}
          </button>
          {session.status === 'finished' ? (
            <Button size="sm" onClick={() => navigate(`/relatorio/${session.id}`)}>
              Ver relatório
            </Button>
          ) : (
            <Button size="sm" variant="subtle" onClick={() => { room.leave(); navigate('/'); }}>
              Sair
            </Button>
          )}
        </div>
      </header>

      {/* Corpo */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[250px_1fr] xl:grid-cols-[250px_1fr_400px]">
        {/* Backlog */}
        <aside className="hidden min-h-0 border-r border-felt-700 bg-felt-900/40 lg:block">
          <ItemList
            items={items}
            activeItemId={session.activeItemId}
            canSelect={isSm && session.status !== 'finished'}
            onSelect={(id) => void room.sm.selectItem(id)}
          />
        </aside>

        {/* Mesa */}
        <main className="min-h-0 overflow-y-auto px-5 py-5">
          {/*
            Abaixo de lg o backlog lateral nao e renderizado. Sem este seletor
            o Scrum Master num notebook menor ou no celular nao teria como
            colocar um item na mesa.
          */}
          {isSm && session.status !== 'finished' && (
            <div className="mx-auto mb-5 max-w-4xl lg:hidden">
              <Select
                aria-label="Item em discussão"
                value={session.activeItemId ?? ''}
                onChange={(e) => {
                  if (e.target.value) void room.sm.selectItem(e.target.value);
                }}
              >
                <option value="">Escolha o item para colocar na mesa…</option>
                {items.map((it, i) => (
                  <option key={it.id} value={it.id}>
                    {i + 1}. {it.title}
                    {it.finalEffort !== null ? ` — ${it.finalEffort} pts` : ''}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {session.status === 'finished' ? (
            <EmptyState
              icon="🏁"
              title="Sessão encerrada"
              description="O relatório com participação, tempos e votos já está disponível."
              action={
                <Button className="mt-2" onClick={() => navigate(`/relatorio/${session.id}`)}>
                  Abrir relatório
                </Button>
              }
            />
          ) : !activeItem ? (
            <EmptyState
              icon="🎴"
              title="Nenhum item na mesa"
              description={
                isSm
                  ? 'Escolha um item na lista para começar a estimar.'
                  : 'Aguarde o Scrum Master colocar um item na mesa.'
              }
            />
          ) : (
            <div className="mx-auto max-w-4xl space-y-5">
              {/* Contexto do item, resumido - o detalhe completo fica na lateral */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge tone={activeItem.type.toLowerCase() === 'bug' ? 'bad' : 'accent'}>
                      {activeItem.type}
                    </Badge>
                    {activeItem.azureId && (
                      <span className="font-mono text-xs text-ink-500">#{activeItem.azureId}</span>
                    )}
                    {roundHistory.length > 0 && (
                      <Badge tone="warn">
                        {roundHistory.length + 1}ª votação
                      </Badge>
                    )}
                  </div>
                  <h1 className="mt-1 text-lg leading-snug font-semibold text-ink-100">
                    {activeItem.title}
                  </h1>
                </div>

                {activeRound?.status === 'voting' && (
                  <div className="text-right">
                    <span className="block text-[11px] text-ink-500">votos</span>
                    <span className="text-2xl font-bold tabular-nums text-accent-soft">
                      {votedCount}
                      <span className="text-base text-ink-500">/{voters.length}</span>
                    </span>
                  </div>
                )}
              </div>

              <Table
                deckId={session.deckId}
                participants={participants}
                round={activeRound}
                meId={me?.id ?? null}
              />

              {activeRound?.status === 'revealed' && activeRound.consensus && (
                <ResultPanel deckId={session.deckId} consensus={activeRound.consensus} />
              )}

              {roundHistory.length > 0 && (
                <details className="rounded-xl border border-felt-700 bg-felt-900/40 px-4 py-2.5">
                  <summary className="cursor-pointer text-xs text-ink-500 hover:text-ink-300">
                    Rodadas anteriores deste item ({roundHistory.length})
                  </summary>
                  <ul className="mt-3 space-y-2">
                    {roundHistory.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge>{r.roundNumber}ª</Badge>
                        {r.votes.map((v) => {
                          const person = participants.find((p) => p.id === v.participantId);
                          return (
                            <span
                              key={v.participantId}
                              className="rounded-md bg-felt-800 px-2 py-0.5 text-ink-300"
                            >
                              {person?.name ?? '?'}:{' '}
                              <strong className="text-ink-100">
                                {cardLabel(session.deckId, v.value)}
                              </strong>
                            </span>
                          );
                        })}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {/* Baralho */}
              {me?.role !== 'observer' && (
                <div
                  className={cx(
                    'rounded-2xl border border-felt-700 bg-felt-900/50 px-5 py-4',
                    !canVote && 'opacity-50',
                  )}
                >
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-xs font-semibold tracking-wide text-ink-300 uppercase">
                      {canVote
                        ? iVoted
                          ? 'Seu voto — pode trocar até revelar'
                          : 'Escolha sua carta'
                        : activeRound?.status === 'revealed'
                          ? 'Votação encerrada'
                          : 'Aguardando o Scrum Master abrir a votação'}
                    </h3>
                    {iVoted && canVote && (
                      <button
                        type="button"
                        onClick={() => void room.retractVote()}
                        className="text-[11px] text-ink-500 underline hover:text-bad"
                      >
                        remover voto
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    {[...deck.values, ...deck.specials].map((value) => (
                      <PokerCard
                        key={String(value)}
                        deckId={session.deckId}
                        value={value as CardValue}
                        selected={myVote === value}
                        disabled={!canVote}
                        onSelect={(v) => void room.vote(v)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {isSm && <ScrumMasterControls />}

              {/*
                Abaixo de xl a lateral de detalhes nao e renderizada. Sem isto,
                quem entra de um notebook menor ou do celular ficaria sem ver
                descricao, criterios e discussao do item.
              */}
              <div className="xl:hidden">
                <Panel className="overflow-hidden">
                  <ItemDetails
                    item={activeItem}
                    azureOrgUrl={config?.azureOrgUrl ?? null}
                    onOpenAzure={
                      activeItem.azureId && session.azureProject
                        ? () => setAzureModalOpen(true)
                        : undefined
                    }
                  />
                </Panel>
              </div>
            </div>
          )}
        </main>

        {/* Detalhes do item */}
        <aside className="hidden min-h-0 border-l border-felt-700 bg-felt-900/40 xl:block">
          {activeItem ? (
            <ItemDetails
              item={activeItem}
              azureOrgUrl={config?.azureOrgUrl ?? null}
              onOpenAzure={
                activeItem.azureId && session.azureProject
                  ? () => setAzureModalOpen(true)
                  : undefined
              }
            />
          ) : (
            <div className="grid h-full place-items-center px-6 text-center text-xs text-ink-500">
              Os detalhes do item aparecem aqui.
            </div>
          )}
        </aside>
      </div>

      {activeItem && (
        <AzureItemModal
          item={activeItem}
          project={session.azureProject}
          open={azureModalOpen}
          canEdit={isSm}
          onClose={(changed) => void handleAzureModalClose(changed)}
        />
      )}

      {room.reveal && (
        <RevealOverlay
          deckId={session.deckId}
          consensus={room.reveal.consensus}
          onDone={room.clearReveal}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ConnectionDot({ connected }: { connected: boolean }) {
  return (
    <span
      className="flex items-center gap-1.5 text-[11px] text-ink-500"
      title={connected ? 'Conectado' : 'Reconectando…'}
    >
      <span
        className={cx(
          'size-2 rounded-full',
          connected ? 'bg-good' : 'animate-pulse bg-warn',
        )}
      />
      <span className="hidden sm:inline">{connected ? 'ao vivo' : 'reconectando'}</span>
    </span>
  );
}

function ScrumMasterControls() {
  const room = useRoom();
  const state = room.state!;
  const { session, activeRound, items, participants } = state;
  const activeItem = items.find((i) => i.id === session.activeItemId) ?? null;
  const deck = getDeck(session.deckId);

  const [finalValue, setFinalValue] = useState<string>('');
  const [syncToAzure, setSyncToAzure] = useState(true);
  const [busy, setBusy] = useState(false);

  const consensus = activeRound?.consensus ?? null;

  // O valor sugerido entra ja preenchido, mas continua editavel pelo SM.
  useEffect(() => {
    if (activeRound?.status === 'revealed' && consensus?.suggested !== null && consensus) {
      setFinalValue(String(consensus.suggested));
    }
  }, [activeRound?.id, activeRound?.status, consensus]);

  const voters = participants.filter((p) => p.role !== 'observer' && p.connected);
  const allVoted =
    activeRound?.status === 'voting' &&
    voters.length > 0 &&
    voters.every((p) => activeRound.votedParticipantIds.includes(p.id));

  const canSync = Boolean(activeItem?.azureId && session.azureProject);

  async function run(fn: () => Promise<void>): Promise<void> {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Mesa do Scrum Master" className="border-accent/25">
      <div className="space-y-4 px-5 py-4">
        {!activeRound || activeRound.status === 'closed' ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <Button loading={busy} onClick={() => void run(room.sm.startRound)}>
              Abrir votação
            </Button>
            <Button variant="ghost" loading={busy} onClick={() => void run(room.sm.skipItem)}>
              Pular item
            </Button>
          </div>
        ) : activeRound.status === 'voting' ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              loading={busy}
              variant={allVoted ? 'success' : 'primary'}
              onClick={() => void run(room.sm.reveal)}
            >
              {allVoted ? 'Todos votaram — revelar' : 'Revelar cartas'}
            </Button>
            <span className="text-xs text-ink-500">
              {allVoted
                ? 'Pode virar as cartas.'
                : `Faltam ${voters.filter((p) => !activeRound.votedParticipantIds.includes(p.id)).length}: ` +
                  voters
                    .filter((p) => !activeRound.votedParticipantIds.includes(p.id))
                    .map((p) => p.name)
                    .join(', ')}
            </span>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Field
                label="Valor final do item"
                hint={
                  consensus?.suggestedReason
                    ? `Sugestão pela ${consensus.suggestedReason}. Você decide o número que vale.`
                    : 'Você decide o número que vale.'
                }
              >
                <div className="flex gap-2">
                  <Select
                    value={deck.values.includes(Number(finalValue)) ? finalValue : ''}
                    onChange={(e) => setFinalValue(e.target.value)}
                    className="flex-1"
                  >
                    <option value="">Outro valor…</option>
                    {deck.values.map((v) => (
                      <option key={v} value={String(v)}>
                        {cardLabel(session.deckId, v)}
                      </option>
                    ))}
                  </Select>
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    value={finalValue}
                    onChange={(e) => setFinalValue(e.target.value)}
                    className="w-28 text-center"
                    placeholder="—"
                  />
                </div>
              </Field>

              <Button
                variant="success"
                loading={busy}
                disabled={finalValue === '' || !Number.isFinite(Number(finalValue))}
                onClick={() =>
                  void run(() => room.sm.finalize(Number(finalValue), syncToAzure && canSync))
                }
              >
                Fechar item
              </Button>
            </div>

            <label
              className={cx(
                'flex cursor-pointer items-center gap-2.5 text-xs',
                !canSync && 'cursor-not-allowed opacity-50',
              )}
            >
              <input
                type="checkbox"
                checked={syncToAzure && canSync}
                disabled={!canSync}
                onChange={(e) => setSyncToAzure(e.target.checked)}
                className="size-4 accent-[#6366f1]"
              />
              <span className="text-ink-300">
                {canSync
                  ? 'Gravar este valor no campo Effort do work item no Azure DevOps'
                  : 'Item sem vínculo com o Azure — o valor fica só no relatório'}
              </span>
            </label>

            <div className="flex flex-wrap gap-2.5 border-t border-felt-700 pt-3.5">
              <Button variant="ghost" loading={busy} onClick={() => void run(room.sm.revote)}>
                Votar de novo
              </Button>
              <Button variant="ghost" loading={busy} onClick={() => void run(room.sm.skipItem)}>
                Pular item
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-felt-700 pt-3.5">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-300">
            <input
              type="checkbox"
              checked={session.autoReveal}
              onChange={(e) => void room.sm.setAutoReveal(e.target.checked)}
              className="size-4 accent-[#6366f1]"
            />
            Revelar sozinho quando todos votarem
          </label>

          <EndSessionButton />
        </div>
      </div>
    </Panel>
  );
}

function EndSessionButton() {
  const room = useRoom();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const sessionId = room.state!.session.id;
  const pending = room.state!.items.filter((i) => i.status === 'pending').length;

  if (!confirming) {
    return (
      <Button size="sm" variant="subtle" onClick={() => setConfirming(true)}>
        Encerrar sessão
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-ink-500">
        {pending > 0 ? `${pending} item(ns) sem estimativa. Encerrar mesmo assim?` : 'Encerrar e gerar o relatório?'}
      </span>
      <Button
        size="sm"
        variant="danger"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          await room.sm.endSession();
          navigate(`/relatorio/${sessionId}`);
        }}
      >
        Sim, encerrar
      </Button>
      <Button size="sm" variant="subtle" onClick={() => setConfirming(false)}>
        Cancelar
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------

function JoinGate({ code }: { code: string }) {
  const room = useRoom();
  const navigate = useNavigate();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [name, setName] = useState(
    () => sessionStorage.getItem('nalapoker.pendingName') ?? loadIdentity()?.name ?? '',
  );
  const [role, setRole] = useState<Role>('voter');
  const [password, setPassword] = useState('');
  const [info, setInfo] = useState<{ name: string; teamName: string; sprintName: string | null; itemCount: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    void api.config().then(setConfig).catch(() => undefined);
    void api
      .sessionByCode(code)
      .then(setInfo)
      .catch(() => setLoadError('Sala não encontrada. Confira o código com o Scrum Master.'));
  }, [code]);

  const needsPassword = role === 'scrum_master' && config?.requiresScrumMasterPassword;

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    try {
      await room.join({
        code,
        name: name.trim(),
        role,
        scrumMasterPassword: needsPassword ? password : undefined,
      });
    } catch {
      /* o erro ja aparece em room.joinError */
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-5 py-10">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>

        <Panel>
          {loadError ? (
            <EmptyState
              icon="🚪"
              title="Sala não encontrada"
              description={loadError}
              action={
                <Button className="mt-2" onClick={() => navigate('/')}>
                  Voltar ao início
                </Button>
              }
            />
          ) : !info ? (
            <div className="grid place-items-center py-16 text-ink-500">
              <Spinner />
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-5 px-6 py-6">
              <div className="text-center">
                <span className="font-mono text-2xl font-bold tracking-[0.35em] text-accent-soft">
                  {code}
                </span>
                <h1 className="mt-2 text-lg font-semibold text-ink-100">{info.name}</h1>
                <p className="text-xs text-ink-500">
                  {info.teamName}
                  {info.sprintName ? ` · ${info.sprintName}` : ''} · {info.itemCount} itens
                </p>
              </div>

              <Field label="Seu nome" error={room.joinError}>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Como o time te conhece"
                  maxLength={40}
                  autoFocus
                  required
                />
              </Field>

              <Field label="Entrar como">
                <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                  <option value="voter">Votante</option>
                  <option value="scrum_master">Scrum Master</option>
                  <option value="observer">Observador (não vota)</option>
                </Select>
              </Field>

              {needsPassword && (
                <Field label="Senha de Scrum Master">
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="off"
                  />
                </Field>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={room.joining}
                disabled={!name.trim()}
              >
                Entrar na mesa
              </Button>
            </form>
          )}
        </Panel>
      </motion.div>
    </div>
  );
}
