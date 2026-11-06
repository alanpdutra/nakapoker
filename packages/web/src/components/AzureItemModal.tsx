import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { PokerItem } from '@nalapoker/shared';
import { api, ApiError, type AzureWorkItemDetail } from '../lib/api';
import { sanitizeAzureHtml } from '../lib/sanitize';
import { dateOnly } from '../lib/format';
import { Badge, Button, Field, Input, Spinner, cx } from './ui';

const FIELD = {
  title: 'System.Title',
  state: 'System.State',
  description: 'System.Description',
  tags: 'System.Tags',
  acceptance: 'Microsoft.VSTS.Common.AcceptanceCriteria',
  repro: 'Microsoft.VSTS.TCM.ReproSteps',
  priority: 'Microsoft.VSTS.Common.Priority',
  severity: 'Microsoft.VSTS.Common.Severity',
} as const;

interface Draft {
  title: string;
  state: string;
  tags: string;
  priority: string;
  severity: string;
  description: string;
  acceptance: string;
  repro: string;
}

function draftFrom(wi: AzureWorkItemDetail): Draft {
  return {
    title: wi.title,
    state: wi.state,
    tags: wi.tags.join('; '),
    priority: wi.priority === null ? '' : String(wi.priority),
    severity: wi.severity ?? '',
    description: wi.description ?? '',
    acceptance: wi.acceptanceCriteria ?? '',
    repro: wi.reproSteps ?? '',
  };
}

/** Editor de campo HTML com alternancia entre codigo e previa renderizada. */
function HtmlField({
  label, value, onChange, rows = 8,
}: { label: string; value: string; onChange: (v: string) => void; rows?: number }) {
  const [preview, setPreview] = useState(false);

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-medium text-ink-300">{label}</span>
        <button
          type="button"
          onClick={() => setPreview((p) => !p)}
          className="text-[11px] text-ink-500 underline hover:text-ink-100"
        >
          {preview ? 'Editar HTML' : 'Ver prévia'}
        </button>
      </div>

      {preview ? (
        <div
          className="min-h-[8rem] rounded-lg border border-felt-700 bg-felt-850 px-3 py-2"
          style={{ minHeight: `${rows * 1.4}rem` }}
        >
          <div
            className="azure-html"
            dangerouslySetInnerHTML={{ __html: sanitizeAzureHtml(value) || '<p><em>Vazio</em></p>' }}
          />
        </div>
      ) : (
        <textarea
          value={value}
          rows={rows}
          onChange={(e) => onChange(e.target.value)}
          spellCheck
          className={cx(
            'w-full resize-y rounded-lg border border-felt-700 bg-felt-850 px-3 py-2',
            'font-mono text-xs leading-relaxed text-ink-100',
            'focus:border-accent focus:ring-2 focus:ring-accent/30 focus:outline-none',
          )}
        />
      )}
    </div>
  );
}

export function AzureItemModal({
  item, project, open, canEdit, onClose,
}: {
  item: PokerItem;
  project: string | null;
  open: boolean;
  canEdit: boolean;
  /** Recebe true quando algo foi gravado, para a sala recarregar o item. */
  onClose: (changed: boolean) => void;
}) {
  const [detail, setDetail] = useState<AzureWorkItemDetail | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [comment, setComment] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const isBug = item.type.toLowerCase() === 'bug';

  const load = useCallback(async () => {
    if (!project || !item.azureId) {
      setError('Este item não está vinculado a um work item do Azure DevOps.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const wi = await api.workItem(project, item.azureId);
      setDetail(wi);
      setDraft(draftFrom(wi));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível carregar o item.');
    } finally {
      setLoading(false);
    }
  }, [project, item.azureId]);

  useEffect(() => {
    if (open) {
      setChanged(false);
      setComment('');
      void load();
    } else {
      setDetail(null);
      setDraft(null);
      setError(null);
    }
  }, [open, load]);

  // Esc fecha o modal - reflexo esperado em qualquer overlay.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose(changed);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, changed, onClose]);

  /** Envia apenas o que realmente mudou: PATCH minimo, menos conflito. */
  const dirtyFields = useMemo(() => {
    if (!detail || !draft) return {};
    const original = draftFrom(detail);
    const out: Record<string, unknown> = {};

    if (draft.title !== original.title && draft.title.trim()) out[FIELD.title] = draft.title.trim();
    if (draft.state !== original.state && draft.state.trim()) out[FIELD.state] = draft.state.trim();
    if (draft.tags !== original.tags) out[FIELD.tags] = draft.tags;
    if (draft.description !== original.description) out[FIELD.description] = draft.description;
    if (draft.priority !== original.priority && draft.priority !== '') {
      const n = Number(draft.priority);
      if (Number.isFinite(n)) out[FIELD.priority] = n;
    }
    if (draft.severity !== original.severity && draft.severity !== '') {
      out[FIELD.severity] = draft.severity;
    }
    if (isBug) {
      if (draft.repro !== original.repro) out[FIELD.repro] = draft.repro;
    } else if (draft.acceptance !== original.acceptance) {
      out[FIELD.acceptance] = draft.acceptance;
    }
    return out;
  }, [detail, draft, isBug]);

  const hasChanges = Object.keys(dirtyFields).length > 0;

  async function save(): Promise<void> {
    if (!project || !item.azureId || !hasChanges) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateWorkItem(project, item.azureId, dirtyFields);
      setDetail(updated);
      setDraft(draftFrom(updated));
      setChanged(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Falha ao gravar no Azure DevOps.');
    } finally {
      setSaving(false);
    }
  }

  async function postComment(): Promise<void> {
    if (!project || !item.azureId || !comment.trim()) return;
    setPostingComment(true);
    setError(null);
    try {
      // Quebras de linha viram <br> para o Azure exibir o comentario certo.
      const html = comment
        .trim()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>');
      await api.addComment(project, item.azureId, html);
      setComment('');
      setChanged(true);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Falha ao publicar o comentário.');
    } finally {
      setPostingComment(false);
    }
  }

  if (!open) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-felt-950/80 p-4 backdrop-blur-sm"
        onClick={() => onClose(changed)}
      >
        <motion.div
          initial={{ scale: 0.96, y: 20, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          exit={{ scale: 0.96, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 26 }}
          onClick={(e) => e.stopPropagation()}
          className={cx(
            'flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden',
            'rounded-2xl border border-felt-700 bg-felt-900 shadow-2xl',
          )}
        >
          {/* Cabecalho */}
          <header className="flex items-center justify-between gap-4 border-b border-felt-700 px-6 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Badge tone={isBug ? 'bad' : 'accent'}>{item.type}</Badge>
                {item.azureId && (
                  <span className="font-mono text-xs text-ink-500">#{item.azureId}</span>
                )}
                {changed && <Badge tone="good">Alterações gravadas</Badge>}
              </div>
              <h2 className="mt-1 truncate text-base font-semibold text-ink-100">
                {detail?.title ?? item.title}
              </h2>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {item.url && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-felt-700 bg-felt-800 px-3 py-1.5 text-xs text-ink-300 hover:bg-felt-700 hover:text-ink-100"
                >
                  Abrir no Azure ↗
                </a>
              )}
              <button
                type="button"
                onClick={() => onClose(changed)}
                aria-label="Fechar"
                className="grid size-8 place-items-center rounded-lg text-ink-500 hover:bg-felt-800 hover:text-ink-100"
              >
                ✕
              </button>
            </div>
          </header>

          {/* Corpo */}
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            {loading ? (
              <div className="grid place-items-center py-20 text-ink-500">
                <Spinner />
                <p className="mt-3 text-sm">Carregando do Azure DevOps…</p>
              </div>
            ) : error && !detail ? (
              <div className="rounded-xl border border-bad/40 bg-bad/10 px-5 py-4 text-sm text-bad">
                {error}
              </div>
            ) : draft && detail ? (
              <div className="space-y-5">
                {error && (
                  <div className="rounded-lg border border-bad/40 bg-bad/10 px-4 py-2.5 text-xs text-bad">
                    {error}
                  </div>
                )}

                {!canEdit && (
                  <div className="rounded-lg border border-felt-600 bg-felt-800 px-4 py-2.5 text-xs text-ink-300">
                    Você está vendo em modo leitura. Apenas o Scrum Master edita durante a sessão.
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Field label="Título">
                      <Input
                        value={draft.title}
                        disabled={!canEdit}
                        onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      />
                    </Field>
                  </div>
                  <Field label="Estado" hint="Use exatamente um estado válido do seu processo.">
                    <Input
                      value={draft.state}
                      disabled={!canEdit}
                      onChange={(e) => setDraft({ ...draft, state: e.target.value })}
                    />
                  </Field>
                  <Field label="Tags" hint="Separadas por ponto e vírgula.">
                    <Input
                      value={draft.tags}
                      disabled={!canEdit}
                      onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
                    />
                  </Field>
                  <Field label="Prioridade">
                    <Input
                      type="number"
                      min={1}
                      max={4}
                      value={draft.priority}
                      disabled={!canEdit}
                      onChange={(e) => setDraft({ ...draft, priority: e.target.value })}
                    />
                  </Field>
                  {isBug && (
                    <Field label="Severidade">
                      <Input
                        value={draft.severity}
                        disabled={!canEdit}
                        onChange={(e) => setDraft({ ...draft, severity: e.target.value })}
                      />
                    </Field>
                  )}
                </div>

                {/* O esforco e escrito pelo jogo, nao aqui: evita conflito com a votacao. */}
                <div className="rounded-xl border border-felt-700 bg-felt-850/50 px-4 py-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-500">
                      Effort no Azure ({detail.effortField.split('.').pop()})
                    </span>
                    <span className="font-semibold text-ink-100">
                      {detail.effort ?? 'sem estimativa'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-ink-500">
                    Este campo é gravado automaticamente quando o Scrum Master fecha a
                    estimativa do item na mesa.
                  </p>
                </div>

                <HtmlField
                  label="Descrição"
                  value={draft.description}
                  onChange={(v) => setDraft({ ...draft, description: v })}
                />

                {isBug ? (
                  <HtmlField
                    label="Passos para reproduzir"
                    value={draft.repro}
                    onChange={(v) => setDraft({ ...draft, repro: v })}
                  />
                ) : (
                  <HtmlField
                    label="Critérios de aceitação"
                    value={draft.acceptance}
                    onChange={(v) => setDraft({ ...draft, acceptance: v })}
                  />
                )}

                {/* Discussao */}
                <div>
                  <h3 className="mb-2 text-xs font-semibold tracking-wide text-ink-500 uppercase">
                    Discussão ({detail.comments.length})
                  </h3>

                  {detail.comments.length === 0 ? (
                    <p className="text-sm text-ink-500 italic">Nenhum comentário ainda.</p>
                  ) : (
                    <ul className="mb-3 max-h-64 space-y-2.5 overflow-y-auto pr-1">
                      {detail.comments.map((c) => (
                        <li
                          key={c.id}
                          className="rounded-xl border border-felt-700 bg-felt-850/50 p-3.5"
                        >
                          <div className="mb-1.5 flex items-baseline justify-between gap-2">
                            <span className="text-xs font-semibold text-ink-100">{c.author}</span>
                            <span className="text-[11px] text-ink-500">{dateOnly(c.createdAt)}</span>
                          </div>
                          <div
                            className="azure-html"
                            dangerouslySetInnerHTML={{ __html: sanitizeAzureHtml(c.text) }}
                          />
                        </li>
                      ))}
                    </ul>
                  )}

                  {canEdit && (
                    <div className="flex gap-2">
                      <textarea
                        value={comment}
                        rows={2}
                        placeholder="Registrar uma decisão da sessão neste item…"
                        onChange={(e) => setComment(e.target.value)}
                        className={cx(
                          'flex-1 resize-y rounded-lg border border-felt-700 bg-felt-850 px-3 py-2',
                          'text-sm text-ink-100 placeholder:text-ink-500',
                          'focus:border-accent focus:ring-2 focus:ring-accent/30 focus:outline-none',
                        )}
                      />
                      <Button
                        variant="ghost"
                        loading={postingComment}
                        disabled={!comment.trim()}
                        onClick={() => void postComment()}
                      >
                        Comentar
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {/* Rodape */}
          <footer className="flex items-center justify-between gap-3 border-t border-felt-700 bg-felt-900 px-6 py-3.5">
            <span className="text-xs text-ink-500">
              {hasChanges
                ? `${Object.keys(dirtyFields).length} campo(s) alterado(s), ainda não gravado(s).`
                : changed
                  ? 'Tudo gravado. Ao fechar, a mesa é atualizada para todos.'
                  : 'Nenhuma alteração pendente.'}
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => onClose(changed)}>
                Fechar
              </Button>
              {canEdit && (
                <Button loading={saving} disabled={!hasChanges} onClick={() => void save()}>
                  Gravar no Azure
                </Button>
              )}
            </div>
          </footer>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
