import React from 'react';

export const focusRing =
  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--hi-navy-accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--hi-surface)]';

export const studioButton =
  'inline-flex h-7 items-center justify-center gap-1.5 border border-[var(--hi-border)] bg-[var(--hi-surface)] px-2 text-[10.5px] font-semibold text-[var(--hi-text)] transition-colors hover:border-[var(--hi-navy-accent)] disabled:cursor-default disabled:opacity-35';

export const studioPrimaryButton =
  'inline-flex h-7 items-center justify-center gap-1.5 border border-[var(--hi-navy-accent)] bg-[var(--hi-navy-accent)] px-2.5 text-[10.5px] font-semibold text-white transition-colors hover:opacity-90 disabled:cursor-default disabled:opacity-35';

export const studioInput =
  'h-7 w-full min-w-0 border border-[var(--hi-border)] bg-transparent px-2 text-[11px] text-[var(--hi-text)] outline-none placeholder:text-[var(--hi-text-muted)]/60 focus:border-[var(--hi-navy-accent)]';

export const studioSelect =
  'h-7 w-full min-w-0 border border-[var(--hi-border)] bg-[var(--hi-surface)] px-1.5 text-[11px] text-[var(--hi-text)] outline-none focus:border-[var(--hi-navy-accent)]';

export const StudioToolButton: React.FC<{
  active?: boolean;
  title: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}> = ({ active = false, title, onClick, disabled = false, children, className = '' }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={active}
    disabled={disabled}
    onClick={onClick}
    className={`flex h-8 w-8 shrink-0 items-center justify-center border transition-colors disabled:cursor-default disabled:opacity-30 ${
      active
        ? 'border-[var(--hi-navy-accent)] bg-[var(--hi-navy-accent)] text-white'
        : 'border-transparent text-[var(--hi-text-muted)] hover:border-[var(--hi-border)] hover:bg-[var(--hi-surface)] hover:text-[var(--hi-text)]'
    } ${focusRing} ${className}`}
  >
    {children}
  </button>
);

export const StudioSection: React.FC<{
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, action, children }) => (
  <section className="border-b border-[var(--hi-border)] px-3 py-3 last:border-b-0">
    <div className="mb-2 flex min-h-5 items-center justify-between gap-2">
      <h3 className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-[var(--hi-text-muted)]">
        {title}
      </h3>
      {action}
    </div>
    <div className="space-y-2">{children}</div>
  </section>
);

export const StudioField: React.FC<{
  label: string;
  children: React.ReactNode;
  hint?: string;
}> = ({ label, children, hint }) => (
  <label className="block min-w-0">
    <span className="mb-1 block truncate text-[9.5px] text-[var(--hi-text-muted)]">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-[9.5px] leading-snug text-[var(--hi-text-muted)]">{hint}</span>}
  </label>
);

export const StudioSegmented: React.FC<{
  options: Array<{ id: string; label: string; icon?: React.ReactNode }>;
  value: string;
  onChange: (id: string) => void;
  ariaLabel: string;
}> = ({ options, value, onChange, ariaLabel }) => (
  <div
    role="group"
    aria-label={ariaLabel}
    className="inline-flex h-7 border border-[var(--hi-border)] bg-[var(--hi-surface)] p-0.5"
  >
    {options.map((option) => (
      <button
        key={option.id}
        type="button"
        aria-pressed={value === option.id}
        title={option.label}
        onClick={() => onChange(option.id)}
        className={`flex items-center gap-1 px-2 text-[10px] font-semibold transition-colors ${
          value === option.id
            ? 'bg-[var(--hi-navy-accent)] text-white'
            : 'text-[var(--hi-text-muted)] hover:text-[var(--hi-text)]'
        }`}
      >
        {option.icon}
        {option.label}
      </button>
    ))}
  </div>
);

export const StudioStatusBar: React.FC<{
  children: React.ReactNode;
  right?: React.ReactNode;
}> = ({ children, right }) => (
  <div className="flex h-6 shrink-0 items-center gap-3 border-t border-[var(--hi-border)] bg-[var(--hi-surface)] px-3 text-[9.5px] text-[var(--hi-text-muted)] tabular-nums">
    <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">{children}</div>
    {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
  </div>
);

export const StudioChip: React.FC<{
  children: React.ReactNode;
  tone?: 'neutral' | 'accent' | 'warn' | 'good';
  title?: string;
}> = ({ children, tone = 'neutral', title }) => {
  const tones = {
    neutral: 'border-[var(--hi-border)] text-[var(--hi-text-muted)]',
    accent: 'border-[var(--hi-navy-accent)] text-[var(--hi-navy-accent)]',
    warn: 'border-amber-500 text-amber-600 dark:text-amber-400',
    good: 'border-emerald-600 text-emerald-700 dark:text-emerald-400',
  } as const;
  return (
    <span
      title={title}
      className={`inline-flex h-5 items-center border px-1.5 text-[9px] font-semibold uppercase tracking-[0.08em] ${tones[tone]}`}
    >
      {children}
    </span>
  );
};

export const StudioEmpty: React.FC<{
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}> = ({ title, children, action }) => (
  <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 p-6 text-center">
    <div className="text-[12px] font-semibold">{title}</div>
    {children && <p className="max-w-sm text-[11px] leading-relaxed text-[var(--hi-text-muted)]">{children}</p>}
    {action}
  </div>
);
