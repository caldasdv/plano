import type { ReactNode } from 'react';
import { cx } from '../../utils/cx';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={cx(
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-field)] px-5 text-center',
        compact ? 'py-5' : 'py-8',
        className
      )}
    >
      {icon ? (
        <div
          className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
          aria-hidden="true"
        >
          {icon}
        </div>
      ) : null}
      <p className="font-display text-[14.5px] font-semibold text-[var(--text-primary)]">{title}</p>
      {description ? (
        <p className="mt-1 max-w-[46ch] text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
