import type { ReactNode } from 'react';

type AlertTone = 'info' | 'success' | 'error' | 'warning';

interface AlertProps {
  tone: AlertTone;
  children: ReactNode;
}

const toneClasses: Record<AlertTone, string> = {
  info: 'bg-[var(--pastel-lavender)] border-[var(--border-hairline)] text-[var(--text-primary)]',
  success:
    'bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success)]',
  error:
    'bg-[var(--status-error-bg)] border-[var(--status-error-border)] text-[var(--status-error)]',
  warning:
    'bg-[var(--status-warning-bg)] border-[var(--status-warning-border)] text-[var(--status-warning)]',
};

export function Alert({ tone, children }: AlertProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-2xl border px-4 py-3 text-sm ${toneClasses[tone]}`}
    >
      {children}
    </div>
  );
}
