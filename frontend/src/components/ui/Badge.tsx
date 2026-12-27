import type { HTMLAttributes } from 'react';
import { cx } from '../../utils/cx';

type BadgeTone = 'default' | 'accent' | 'done' | 'pending' | 'overdue' | 'warn';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = 'default', className, children, ...rest }: BadgeProps) {
  return (
    <span className={cx('badge', tone !== 'default' && `badge-${tone}`, className)} {...rest}>
      {children}
    </span>
  );
}
