import { useState, type ReactNode } from 'react';
import type { PokerItem } from '@nalapoker/shared';
import { sanitizeAzureHtml } from '../lib/sanitize';
import { dateOnly } from '../lib/format';
import { Badge, Button, cx } from './ui';

function typeTone(type: string): 'bad' | 'accent' | 'neutral' {
  const t = type.toLowerCase();
  if (t === 'bug') return 'bad';
  if (t.includes('backlog') || t.includes('story')) return 'accent';
  return 'neutral';
}

function stateTone(state: string): 'good' | 'warn' | 'accent' | 'neutral' {
  const s = state.toLowerCase();
  if (s === 'done' || s === 'closed' || s === 'resolved') return 'good';
  if (s === 'active' || s === 'committed' || s === 'in progress') return 'warn';
  if (s === 'new' || s === 'proposed' || s === 'approved') return 'accent';
  return 'neutral';
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h4 className="mb-1.5 text-[11px] font-semibold tracking-wide text-ink-500 uppercase">
        {title}
      </h4>
      {children}
    </div>
  );
}

function Html({ html }: { html: string | null }) {
  const clean = sanitizeAzureHtml(html);
  if (!clean.trim()) {
    return <p className="text-sm text-ink-500 italic">Não preenchido no Azure.</p>;
  }
  return <div className="azure-html" dangerouslySetInnerHTML={{ __html: clean }} />;
}

function MetaRow({ label, value }: { label: string; value: ReactNode }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="flex items-baseline gap-2 text-xs">
      <span className="shrink-0 text-ink-500">{label}</span>
      <span className="min-w-0 truncate text-ink-300">{value}</span>
    </div>
  );
}

export function ItemDetails({
  item, onOpenAzure, azureOrgUrl,
}: {
  item: PokerItem;
  onOpenAzure?: () => void;
  azureOrgUrl?: string | null;
}) {
  const [tab, setTab] = useState<'detalhes' | 'discussao'>('detalhes');

  const tabs = [
    { id: 'detalhes' as const, label: 'Detalhes' },
    { id: 'discussao' as const, label: `Discussão (${item.comments.length})` },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Cabecalho */}
      <div className="border-b border-felt-700 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={typeTone(item.type)}>{item.type}</Badge>
          {item.state && <Badge tone={stateTone(item.state)}>{item.state}</Badge>}
          {item.azureId && (
            <span className="font-mono text-xs text-ink-500">#{item.azureId}</span>
          )}
          {item.finalEffort !== null && (
            <Badge tone="good">
              {item.finalEffort} {item.finalEffort === 1 ? 'ponto' : 'pontos'}
              {item.syncedToAzure ? ' · no Azure' : ' · local'}
            </Badge>
          )}
        </div>

        <h3 className="mt-2.5 text-lg leading-snug font-semibold text-ink-100">{item.title}</h3>

        <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
          <MetaRow label="Responsável" value={item.assignedTo ?? 'Não atribuído'} />
          <MetaRow label="Sprint" value={item.iterationPath?.split('\\').pop()} />
          <MetaRow label="Área" value={item.areaPath?.split('\\').pop()} />
          <MetaRow label="Prioridade" value={item.priority} />
          <MetaRow label="Severidade" value={item.severity} />
          <MetaRow
            label="Effort atual"
            value={item.effort === null ? 'Sem estimativa' : String(item.effort)}
          />
        </div>

        {item.tags.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {item.tags.map((tag) => (
              <Badge key={tag}>{tag}</Badge>
            ))}
          </div>
        )}

        {(onOpenAzure || item.url) && (
          <div className="no-print mt-3.5 flex flex-wrap gap-2">
            {onOpenAzure && (
              <Button size="sm" variant="ghost" onClick={onOpenAzure}>
                <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor">
                  <path d="M20 6 8.5 17.5 3 12l1.4-1.4 4.1 4.1L18.6 4.6 20 6Z" />
                </svg>
                Ver e editar campos
              </Button>
            )}
            {item.url && (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-lg border border-felt-700 bg-felt-800',
                  'px-3 py-1.5 text-xs font-medium text-ink-300',
                  'transition-colors hover:bg-felt-700 hover:text-ink-100',
                )}
                title={azureOrgUrl ? `Abrir em ${azureOrgUrl}` : 'Abrir no Azure DevOps'}
              >
                Abrir no Azure DevOps
                <svg viewBox="0 0 24 24" className="size-3" fill="currentColor">
                  <path d="M14 3v2h3.6l-9.8 9.8 1.4 1.4L19 6.4V10h2V3h-7ZM5 5h5V3H3v18h18v-7h-2v5H5V5Z" />
                </svg>
              </a>
            )}
          </div>
        )}
      </div>

      {/* Abas */}
      <div className="no-print flex gap-1 border-b border-felt-700 px-5 pt-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cx(
              'rounded-t-lg px-3 py-2 text-xs font-medium transition-colors',
              tab === t.id
                ? 'border-b-2 border-accent text-ink-100'
                : 'border-b-2 border-transparent text-ink-500 hover:text-ink-300',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Conteudo */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {tab === 'detalhes' ? (
          <>
            <Section title="Descrição">
              <Html html={item.description} />
            </Section>

            {item.type.toLowerCase() === 'bug' ? (
              <Section title="Passos para reproduzir">
                <Html html={item.reproSteps} />
              </Section>
            ) : (
              <Section title="Critérios de aceitação">
                <Html html={item.acceptanceCriteria} />
              </Section>
            )}
          </>
        ) : item.comments.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-500">
            Nenhum comentário neste item.
          </p>
        ) : (
          <ul className="space-y-3">
            {item.comments.map((c) => (
              <li key={c.id} className="rounded-xl border border-felt-700 bg-felt-850/50 p-3.5">
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-100">{c.author}</span>
                  <span className="text-[11px] text-ink-500">{dateOnly(c.createdAt)}</span>
                </div>
                <Html html={c.text} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
