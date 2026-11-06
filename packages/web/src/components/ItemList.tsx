import type { PokerItem } from '@nalapoker/shared';
import { Badge, cx } from './ui';

const STATUS_ICON: Record<PokerItem['status'], string> = {
  pending: '○',
  voting: '◉',
  estimated: '✓',
  skipped: '⊘',
};

export function ItemList({
  items, activeItemId, canSelect, onSelect,
}: {
  items: PokerItem[];
  activeItemId: string | null;
  canSelect: boolean;
  onSelect: (itemId: string) => void;
}) {
  const done = items.filter((i) => i.status === 'estimated').length;
  const points = items.reduce((sum, i) => sum + (i.finalEffort ?? 0), 0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-felt-700 px-4 py-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xs font-semibold tracking-wide text-ink-300 uppercase">
            Backlog da sessão
          </h2>
          <span className="text-[11px] text-ink-500">
            {done}/{items.length}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-felt-800">
          <div
            className="h-full rounded-full bg-good transition-all duration-500"
            style={{ width: items.length ? `${(done / items.length) * 100}%` : '0%' }}
          />
        </div>
        <p className="mt-1.5 text-[11px] text-ink-500">
          {points > 0 ? `${points} pontos estimados` : 'Nenhum ponto ainda'}
        </p>
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto">
        {items.map((item, index) => {
          const active = item.id === activeItemId;
          return (
            <li key={item.id}>
              <button
                type="button"
                disabled={!canSelect}
                onClick={() => onSelect(item.id)}
                className={cx(
                  'w-full border-l-2 px-4 py-2.5 text-left transition-colors',
                  active
                    ? 'border-accent bg-accent/10'
                    : 'border-transparent hover:bg-felt-850/60',
                  !canSelect && 'cursor-default',
                )}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={cx(
                      'w-3 shrink-0 text-xs',
                      item.status === 'estimated' && 'text-good',
                      item.status === 'voting' && 'text-accent-soft',
                      item.status === 'skipped' && 'text-ink-500',
                      item.status === 'pending' && 'text-ink-500',
                    )}
                  >
                    {STATUS_ICON[item.status]}
                  </span>
                  <span className="shrink-0 text-[10px] text-ink-500">{index + 1}</span>
                  {item.azureId && (
                    <span className="shrink-0 font-mono text-[10px] text-ink-500">
                      #{item.azureId}
                    </span>
                  )}
                  {item.finalEffort !== null && (
                    <Badge tone="good" className="ml-auto">
                      {item.finalEffort}
                    </Badge>
                  )}
                </div>
                <p
                  className={cx(
                    'mt-0.5 line-clamp-2 pl-5 text-xs leading-snug',
                    active ? 'text-ink-100' : 'text-ink-300',
                    item.status === 'skipped' && 'line-through opacity-50',
                  )}
                >
                  {item.title}
                </p>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
