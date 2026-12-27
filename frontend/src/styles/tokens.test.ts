/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const tokensCss = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');

function parseBlock(selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = tokensCss.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) throw new Error(`Bloco ${selector} não encontrado em tokens.css`);
  const tokens: Record<string, string> = {};
  for (const declaration of match[1].matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    tokens[`--${declaration[1]}`] = declaration[2].trim();
  }
  return tokens;
}

function hexToRgb(hex: string): [number, number, number] {
  const raw = hex.replace('#', '').trim();
  const normalized =
    raw.length === 3
      ? raw
          .split('')
          .map((char) => char + char)
          .join('')
      : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new Error(`Cor inválida: ${hex}`);
  }
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(foreground: string, background: string): number {
  const fg = relativeLuminance(foreground);
  const bg = relativeLuminance(background);
  const [lighter, darker] = fg >= bg ? [fg, bg] : [bg, fg];
  return (lighter + 0.05) / (darker + 0.05);
}

const themes = [
  { name: 'Light', selector: ':root' },
  { name: 'Dark', selector: '[data-theme="dark"]' },
] as const;

describe.each(themes)('tokens de contraste WCAG 1.4.11 — $name', ({ selector }) => {
  const tokens = parseBlock(selector);

  it('barra de progresso tem contraste >= 3:1 contra o preenchimento', () => {
    const ratio = contrastRatio(tokens['--track-bg'], tokens['--action-primary']);
    expect(ratio).toBeGreaterThanOrEqual(3);
  });

  it.each(['--bg-canvas', '--bg-surface', '--bg-field'])(
    'borda forte tem contraste >= 3:1 contra %s',
    (surface) => {
      const ratio = contrastRatio(tokens['--border-strong'], tokens[surface]);
      expect(ratio).toBeGreaterThanOrEqual(3);
    }
  );
});
