import type { ReactNode } from 'react';

export interface BrandLogoProps {
  size?: number;
  className?: string;
  decorative?: boolean;
}

/** Marca do Plano, fiel a `assets/plan-logo.svg`. */
export function BrandLogo({ size = 32, className, decorative = false }: BrandLogoProps) {
  const a11y = decorative
    ? { 'aria-hidden': true as const }
    : { role: 'img', 'aria-label': 'Plano' };
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 96 96"
      width={size}
      height={size}
      className={className}
      {...a11y}
    >
      <rect width="96" height="96" rx="27" fill="#06457F" />
      <path
        d="M29 67V28h18.5c11.3 0 18.5 5.7 18.5 15.5S58.8 59 47.5 59H38"
        fill="none"
        stroke="#FFFFFF"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="8"
      />
      <circle cx="68" cy="67" r="5" fill="#A8C4EC" />
      <path
        d="M68 67c8-7 11-15 8-24"
        fill="none"
        stroke="#A8C4EC"
        strokeLinecap="round"
        strokeWidth="3"
        opacity=".9"
      />
    </svg>
  );
}

export function BrandLockup({ size = 32, subtitle }: { size?: number; subtitle?: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandLogo size={size} />
      <div className="min-w-0 leading-none">
        <span className="font-display text-[20px] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
          Plano
        </span>
        {subtitle ? (
          <span className="mt-1 block text-[11px] font-medium text-[var(--text-tertiary)]">
            {subtitle}
          </span>
        ) : null}
      </div>
    </div>
  );
}
