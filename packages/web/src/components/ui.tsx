import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'ghost' | 'danger' | 'success' | 'subtle';

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-accent text-white hover:bg-accent-soft disabled:hover:bg-accent shadow-lg shadow-accent/20',
  success: 'bg-good text-felt-950 font-semibold hover:brightness-110',
  danger: 'bg-bad text-white hover:brightness-110',
  ghost:
    'bg-felt-800 text-ink-300 hover:bg-felt-700 hover:text-ink-100 border border-felt-700',
  subtle: 'bg-transparent text-ink-500 hover:text-ink-100 hover:bg-felt-800',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export function Button({
  variant = 'primary', size = 'md', loading, className, children, disabled, ...rest
}: ButtonProps) {
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-6 py-3 text-base',
  };
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium',
        'transition-all duration-150 active:scale-[0.98]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft',
        'disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100',
        VARIANTS[variant], sizes[size], className,
      )}
    >
      {loading && <Spinner className="size-3.5" />}
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cx('animate-spin', className ?? 'size-5')} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Panel({
  children, className, title, subtitle, actions,
}: {
  children: ReactNode; className?: string;
  title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode;
}) {
  return (
    <section
      className={cx(
        'rounded-2xl border border-felt-700 bg-felt-900/70 backdrop-blur-sm print-plain',
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex items-start justify-between gap-4 border-b border-felt-700 px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-ink-100">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Field({
  label, hint, error, children,
}: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-ink-300">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-bad">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-ink-500">{hint}</span>
      ) : null}
    </label>
  );
}

const CONTROL =
  'w-full rounded-lg border border-felt-700 bg-felt-850 px-3 py-2 text-sm text-ink-100 ' +
  'placeholder:text-ink-500 transition-colors ' +
  'focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 ' +
  'disabled:opacity-50 disabled:cursor-not-allowed';

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={cx(CONTROL, className)} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cx(CONTROL, 'cursor-pointer', className)}>
      {children}
    </select>
  );
}

export function Badge({
  children, tone = 'neutral', className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'accent';
  className?: string;
}) {
  const tones = {
    neutral: 'bg-felt-800 text-ink-300 border-felt-700',
    good: 'bg-good/15 text-good border-good/30',
    warn: 'bg-warn/15 text-warn border-warn/30',
    bad: 'bg-bad/15 text-bad border-bad/30',
    accent: 'bg-accent/15 text-accent-soft border-accent/30',
  };
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5',
        'text-[11px] font-medium whitespace-nowrap',
        tones[tone], className,
      )}
    >
      {children}
    </span>
  );
}

export function Stat({
  label, value, hint, tone,
}: {
  label: string; value: ReactNode; hint?: ReactNode;
  tone?: 'good' | 'warn' | 'bad';
}) {
  const toneClass =
    tone === 'good' ? 'text-good' : tone === 'warn' ? 'text-warn' : tone === 'bad' ? 'text-bad' : 'text-ink-100';
  return (
    <div className="rounded-xl border border-felt-700 bg-felt-850/60 px-4 py-3 print-plain">
      <div className="text-[11px] font-medium uppercase tracking-wide text-ink-500">{label}</div>
      <div className={cx('mt-1 text-2xl font-semibold tabular-nums', toneClass)}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-ink-500">{hint}</div>}
    </div>
  );
}

export function EmptyState({
  icon, title, description, action,
}: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      {icon && <div className="text-4xl opacity-40">{icon}</div>}
      <h3 className="text-sm font-medium text-ink-300">{title}</h3>
      {description && <p className="max-w-sm text-xs text-ink-500">{description}</p>}
      {action}
    </div>
  );
}

export function Avatar({
  name, color, size = 'md', dimmed,
}: { name: string; color: string; size?: 'sm' | 'md' | 'lg'; dimmed?: boolean }) {
  const sizes = { sm: 'size-7 text-[10px]', md: 'size-10 text-xs', lg: 'size-14 text-base' };
  const letters = name.trim().split(/\s+/);
  const short =
    letters.length === 1
      ? letters[0].slice(0, 2).toUpperCase()
      : (letters[0][0] + letters[letters.length - 1][0]).toUpperCase();

  return (
    <div
      className={cx(
        'grid place-items-center rounded-full font-bold text-white',
        'ring-2 ring-felt-950 transition-opacity',
        sizes[size], dimmed && 'opacity-40',
      )}
      style={{ background: color }}
      title={name}
    >
      {short}
    </div>
  );
}
