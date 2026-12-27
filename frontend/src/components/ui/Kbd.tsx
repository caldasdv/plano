import type { HTMLAttributes } from 'react';
import { cx } from '../../utils/cx';

export function Kbd({ className, children, ...rest }: HTMLAttributes<HTMLElement>) {
  return (
    <kbd className={cx('kbd', className)} {...rest}>
      {children}
    </kbd>
  );
}
