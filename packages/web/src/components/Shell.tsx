import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cx } from './ui';

export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cx('flex items-center gap-2.5 transition-opacity hover:opacity-80', className)}>
      <span className="grid size-9 place-items-center rounded-xl bg-accent text-lg shadow-lg shadow-accent/30">
        🃏
      </span>
      <span className="text-lg font-bold tracking-tight text-ink-100">
        Nala<span className="text-accent-soft">Poker</span>
      </span>
    </Link>
  );
}

export function Shell({
  children, header, wide,
}: { children: ReactNode; header?: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="no-print sticky top-0 z-30 border-b border-felt-700/60 bg-felt-950/80 backdrop-blur-md">
        <div
          className={cx(
            'mx-auto flex items-center justify-between gap-4 px-5 py-3',
            wide ? 'max-w-[1800px]' : 'max-w-6xl',
          )}
        >
          <Logo />
          {header}
        </div>
      </header>

      <main className={cx('mx-auto w-full flex-1 px-5 py-7', wide ? 'max-w-[1800px]' : 'max-w-6xl')}>
        {children}
      </main>
    </div>
  );
}

export function NavLinks() {
  const cls =
    'rounded-lg px-3 py-1.5 text-xs font-medium text-ink-500 transition-colors hover:bg-felt-800 hover:text-ink-100';
  return (
    <nav className="flex items-center gap-1">
      <Link to="/" className={cls}>Sessões</Link>
      <Link to="/indicadores" className={cls}>Indicadores</Link>
    </nav>
  );
}
