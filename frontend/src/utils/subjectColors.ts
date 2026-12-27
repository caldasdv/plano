import type { CSSProperties } from 'react';

export interface SubjectColorSet {
  base: string;
  soft: string;
  text: string;
}

export interface SubjectSwatch {
  hex: string;
  label: string;
  light: SubjectColorSet;
  dark: SubjectColorSet;
}

export const DEFAULT_SUBJECT_COLOR = '#0474C4';

/** 6 swatches padrão acessíveis (Light e Dark), aprovados no Design System. */
export const SUBJECT_PALETTE: SubjectSwatch[] = [
  {
    hex: '#0474C4',
    label: 'Azul',
    light: { base: '#0474C4', soft: '#E7F2FB', text: '#06457F' },
    dark: { base: '#69BAF2', soft: '#0F2D47', text: '#B9DDF9' },
  },
  {
    hex: '#0F7C8A',
    label: 'Petróleo',
    light: { base: '#0F7C8A', soft: '#E5F4F6', text: '#075B66' },
    dark: { base: '#55C3CF', soft: '#0D2E34', text: '#A7E4EA' },
  },
  {
    hex: '#2B7A4B',
    label: 'Verde',
    light: { base: '#2B7A4B', soft: '#E8F4EC', text: '#1D5B36' },
    dark: { base: '#6CCB91', soft: '#112F1E', text: '#B2E8C7' },
  },
  {
    hex: '#6E56B8',
    label: 'Violeta',
    light: { base: '#6E56B8', soft: '#EFECFA', text: '#4E3891' },
    dark: { base: '#A998EC', soft: '#251F43', text: '#D3C9FA' },
  },
  {
    hex: '#94600C',
    label: 'Ocre',
    light: { base: '#94600C', soft: '#FAF0DD', text: '#6F4605' },
    dark: { base: '#E7B95D', soft: '#332611', text: '#F5D99B' },
  },
  {
    hex: '#B05A35',
    label: 'Terracota',
    light: { base: '#B05A35', soft: '#FAEEE8', text: '#833B1D' },
    dark: { base: '#E69A79', soft: '#342018', text: '#F5C5B0' },
  },
];

export function normalizeHex(color: string | null | undefined): string | null {
  if (!color) return null;
  const trimmed = color.trim();
  const short = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toUpperCase();
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHex(hex) ?? DEFAULT_SUBJECT_COLOR;
  return [
    parseInt(normalized.slice(1, 3), 16),
    parseInt(normalized.slice(3, 5), 16),
    parseInt(normalized.slice(5, 7), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

/** Mistura `a` com `b`: amount 0 = a, 1 = b. */
export function mixColors(a: string, b: string, amount: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const t = Math.max(0, Math.min(1, amount));
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function channelLuminance(channel: number): number {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function contrastRatio(a: string, b: string): number {
  const lumA = relativeLuminance(a);
  const lumB = relativeLuminance(b);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function ensureContrast(color: string, background: string, minimum: number, lighten: boolean): string {
  const target = lighten ? '#FFFFFF' : '#000000';
  for (let step = 0; step <= 20; step += 1) {
    const candidate = mixColors(color, target, step * 0.04);
    if (contrastRatio(candidate, background) >= minimum) return candidate;
  }
  return target;
}

/** Gera/recupera a paleta legível (base, soft, text) para Light ou Dark. */
export function subjectPalette(
  color: string | null | undefined,
  mode: 'light' | 'dark'
): SubjectColorSet {
  const normalized = normalizeHex(color) ?? DEFAULT_SUBJECT_COLOR;
  const swatch = SUBJECT_PALETTE.find((item) => item.hex.toUpperCase() === normalized);
  if (swatch) return swatch[mode];

  if (mode === 'light') {
    const base = ensureContrast(normalized, '#FFFFFF', 3, false);
    const soft = mixColors(base, '#FFFFFF', 0.86);
    const text = ensureContrast(mixColors(base, '#000000', 0.3), soft, 4.5, false);
    return { base, soft, text };
  }

  const base = ensureContrast(normalized, '#111C2E', 4.5, true);
  const soft = mixColors(normalized, '#0B1320', 0.82);
  const text = ensureContrast(mixColors(base, '#FFFFFF', 0.4), soft, 4.5, true);
  return { base, soft, text };
}

export function subjectCssVars(
  color: string | null | undefined,
  isDark: boolean
): CSSProperties {
  const palette = subjectPalette(color, isDark ? 'dark' : 'light');
  return {
    '--subject-base': palette.base,
    '--subject-soft': palette.soft,
    '--subject-text': palette.text,
  } as CSSProperties;
}
