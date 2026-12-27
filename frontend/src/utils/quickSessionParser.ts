import type { Subject } from '../api/types';
import { addDays, pad2, toISODate } from './dates';

export interface QuickSessionParse {
  subjectId: string | null;
  subjectName: string | null;
  durationMinutes: number | null;
  date: string | null;
  time: string | null;
  goal: string;
  hasAnyField: boolean;
}

export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wholeWordRegex(word: string): RegExp {
  return new RegExp(`(^|[^a-z0-9])(${escapeRegExp(word)})(?=$|[^a-z0-9])`, 'g');
}

const SUBJECT_STOPWORDS = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'e',
  'em',
  'a',
  'o',
  'as',
  'os',
  'para',
  'com',
  'of',
]);

function significantWords(normalizedSubject: string): string[] {
  return normalizedSubject
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !SUBJECT_STOPWORDS.has(word));
}

function findSubjectMatch(
  normalizedInput: string,
  subjects: Subject[]
): { subject: Subject; spans: Array<[number, number]> } | null {
  const candidates = [...subjects].sort((a, b) => b.name.length - a.name.length);

  for (const subject of candidates) {
    const normalizedName = normalizeSearchText(subject.name).trim();
    if (!normalizedName) continue;
    const index = normalizedInput.indexOf(normalizedName);
    if (index >= 0) {
      return { subject, spans: [[index, index + normalizedName.length]] };
    }
  }

  let best: { subject: Subject; spans: Array<[number, number]>; hits: number } | null = null;
  for (const subject of candidates) {
    const normalizedName = normalizeSearchText(subject.name).trim();
    const words = significantWords(normalizedName);
    if (words.length === 0) continue;
    const spans: Array<[number, number]> = [];
    let hits = 0;
    for (const word of words) {
      const regex = wholeWordRegex(word);
      const match = regex.exec(normalizedInput);
      if (match) {
        hits += 1;
        const start = match.index + match[1].length;
        spans.push([start, start + word.length]);
      }
    }
    const needed = Math.max(1, Math.ceil(words.length / 2));
    if (hits < needed || spans.length === 0) continue;
    if (
      !best ||
      hits > best.hits ||
      (hits === best.hits && subject.name.length > best.subject.name.length)
    ) {
      best = { subject, spans, hits };
    }
  }
  return best ? { subject: best.subject, spans: best.spans } : null;
}

function validDateParts(year: number, month: number, day: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

interface MaskContext {
  masked: string;
  ranges: Array<[number, number]>;
}

interface MaskHandler {
  (match: string, groups: string[], start: number): void;
}

function maskPattern(
  context: MaskContext,
  pattern: RegExp,
  handler: MaskHandler
): void {
  context.masked = context.masked.replace(pattern, (...args) => {
    const match = String(args[0]);
    const offset = args[args.length - 2] as number;
    const groups = args.slice(1, -2).map((value) => (value == null ? '' : String(value)));
    if (match.length === 0) return match;
    handler(match, groups, offset);
    context.ranges.push([offset, offset + match.length]);
    return ' '.repeat(match.length);
  });
}

const WEEKDAY_PATTERN =
  '(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira)?';
const WEEKDAY_TARGET: Record<string, number> = {
  segunda: 0,
  terca: 1,
  quarta: 2,
  quinta: 3,
  sexta: 4,
  sabado: 5,
  domingo: 6,
};

/**
 * Interpreta atalhos em português para planejar sessões de estudo.
 * Ex.: "Banco de Dados 45 min amanhã 18h" resulta em disciplina, duração, data e horário.
 */
export function parseQuickSession(
  input: string,
  subjects: Subject[],
  referenceDate: Date = new Date()
): QuickSessionParse {
  const original = input ?? '';
  const normalized = normalizeSearchText(original);
  const context: MaskContext = { masked: normalized, ranges: [] };

  const result: QuickSessionParse = {
    subjectId: null,
    subjectName: null,
    durationMinutes: null,
    date: null,
    time: null,
    goal: '',
    hasAnyField: false,
  };

  if (!normalized.trim()) {
    return result;
  }

  const refDay = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());

  // 1. Disciplina (match exato sem acento ou por palavras significativas).
  const subjectMatch = findSubjectMatch(normalized, subjects);
  if (subjectMatch) {
    result.subjectId = subjectMatch.subject.id;
    result.subjectName = subjectMatch.subject.name;
    for (const [start, end] of subjectMatch.spans) {
      context.ranges.push([start, end]);
      context.masked =
        context.masked.slice(0, start) + ' '.repeat(end - start) + context.masked.slice(end);
    }
  }

  // 2. Horários explícitos com dois-pontos: 09:15, 18:30.
  maskPattern(context, /(^|\s)([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?=\s|$)/g, (_match, groups) => {
    if (result.time === null) {
      result.time = `${pad2(Number(groups[1]))}:${groups[2]}`;
    }
  });

  // 3. Horários com "h" e minutos: 18h30 (duração quando hora <= 5: 1h30 = 90 min).
  maskPattern(
    context,
    /(^|\s)(\d{1,2})\s*h\s*(\d{2})\s*(min|minutos?)?(?=\s|$)/g,
    (_match, groups) => {
      const hours = Number(groups[1]);
      const minutes = Number(groups[2]);
      const hasMinuteUnit = Boolean(groups[3]);
      if (minutes > 59) return;
      if (hasMinuteUnit || hours <= 5) {
        if (result.durationMinutes === null && hours * 60 + minutes > 0) {
          result.durationMinutes = hours * 60 + minutes;
        }
      } else if (hours <= 23 && result.time === null) {
        result.time = `${pad2(hours)}:${pad2(minutes)}`;
      }
    }
  );

  // 4. Horas decimais ou inteiras com "h": 2h, 1,5h, 18h.
  maskPattern(context, /(^|\s)(\d+(?:[.,]\d+)?)\s*h(?=\s|$)/g, (_match, groups) => {
    const raw = groups[1].replace(',', '.');
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) return;
    if (!raw.includes('.')) {
      if (value <= 5) {
        if (result.durationMinutes === null) result.durationMinutes = value * 60;
      } else if (value <= 23) {
        if (result.time === null) result.time = `${pad2(value)}:00`;
      }
      return;
    }
    if (value <= 12 && result.durationMinutes === null) {
      result.durationMinutes = Math.round(value * 60);
    }
  });

  // 5. Minutos: 45 min, 30 minutos.
  maskPattern(context, /(^|\s)(\d{1,4})\s*(?:min|minutos?)(?=\s|$)/g, (_match, groups) => {
    const value = Number(groups[1]);
    if (value > 0 && result.durationMinutes === null) {
      result.durationMinutes = value;
    }
  });

  // 6. Datas por extenso: hoje, amanhã, depois de amanhã.
  if (result.date === null) {
    maskPattern(context, /(^|\s)depois\s+de\s+amanha(?=\s|$)/g, () => {
      if (result.date === null) result.date = toISODate(addDays(refDay, 2));
    });
  }
  if (result.date === null) {
    maskPattern(context, /(^|\s)hoje(?=\s|$)/g, () => {
      if (result.date === null) result.date = toISODate(refDay);
    });
  }
  if (result.date === null) {
    maskPattern(context, /(^|\s)amanha(?=\s|$)/g, () => {
      if (result.date === null) result.date = toISODate(addDays(refDay, 1));
    });
  }

  // 7. Dia da semana: segunda … domingo (próxima ocorrência, incluindo hoje).
  if (result.date === null) {
    maskPattern(
      context,
      new RegExp(`(^|\\s)${WEEKDAY_PATTERN}(?=\\s|$)`, 'g'),
      (_match, groups) => {
        if (result.date !== null) return;
        const target = WEEKDAY_TARGET[groups[1]];
        if (target === undefined) return;
        const current = (refDay.getDay() + 6) % 7;
        const diff = (target - current + 7) % 7;
        result.date = toISODate(addDays(refDay, diff));
      }
    );
  }

  // 8. Data numérica: 27/12, 27/12/2026.
  if (result.date === null) {
    maskPattern(
      context,
      /(^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s|$)/g,
      (_match, groups) => {
        if (result.date !== null) return;
        const day = Number(groups[1]);
        const month = Number(groups[2]);
        const rawYear = groups[3];
        let year = refDay.getFullYear();
        const explicitYear = Boolean(rawYear);
        if (rawYear) {
          year = rawYear.length === 2 ? 2000 + Number(rawYear) : Number(rawYear);
        }
        let candidate = validDateParts(year, month, day);
        if (!candidate) return;
        if (!explicitYear && candidate.getTime() < refDay.getTime()) {
          candidate = validDateParts(year + 1, month, day);
        }
        if (candidate) result.date = toISODate(candidate);
      }
    );
  }

  // 9. Objetivo: texto restante depois de remover os trechos interpretados.
  const covered = new Array(original.length).fill(false);
  for (const [start, end] of context.ranges) {
    for (let index = Math.max(0, start); index < Math.min(original.length, end); index += 1) {
      covered[index] = true;
    }
  }
  let remainder = '';
  for (let index = 0; index < original.length; index += 1) {
    remainder += covered[index] ? ' ' : original[index];
  }
  const tokens = remainder
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[,.;:\-–—]+|[,.;:\-–—]+$/g, '')
    .trim()
    .split(' ')
    .filter(Boolean);
  const connectors = new Set([
    'as',
    'a',
    'de',
    'do',
    'da',
    'em',
    'no',
    'na',
    'para',
    'ate',
    'dia',
    'e',
  ]);
  while (tokens.length > 0 && connectors.has(normalizeSearchText(tokens[0]))) {
    tokens.shift();
  }
  while (
    tokens.length > 0 &&
    connectors.has(normalizeSearchText(tokens[tokens.length - 1]))
  ) {
    tokens.pop();
  }
  result.goal = tokens.join(' ').trim();

  result.hasAnyField = Boolean(
    result.subjectId || result.durationMinutes !== null || result.date || result.time
  );

  return result;
}
