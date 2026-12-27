export const MONTHS_SHORT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

export const MONTHS_LONG = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** Índice 0 = segunda … 6 = domingo (mesma convenção de `weekday` da API). */
export const WEEKDAYS_LONG_MON = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo',
];

export const WEEKDAYS_SHORT_MON = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export const WEEKDAYS_INITIAL_MON = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

const WEEKDAYS_LONG_SUN = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

export const DAY_START_MINUTES = 7 * 60;
export const DAY_END_MINUTES = 22 * 60;

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function toISODate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseISODate(iso: string): Date {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function addDays(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isSameISODate(a: string, b: string): boolean {
  return a.slice(0, 10) === b.slice(0, 10);
}

/** Segunda-feira da semana que contém `date` (00:00 local). */
export function startOfWeek(date: Date): Date {
  const base = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const weekdayMon = (base.getDay() + 6) % 7;
  return addDays(base, -weekdayMon);
}

export function endOfWeek(date: Date): Date {
  return addDays(startOfWeek(date), 6);
}

/** Índice 0 = segunda … 6 = domingo. */
export function weekdayIndexMon(date: Date): number {
  return (date.getDay() + 6) % 7;
}

export function formatDayMonth(dateOrIso: Date | string): string {
  const date = typeof dateOrIso === 'string' ? parseISODate(dateOrIso) : dateOrIso;
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}`;
}

export function formatDateBR(dateOrIso: Date | string): string {
  const date = typeof dateOrIso === 'string' ? parseISODate(dateOrIso) : dateOrIso;
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** Ex.: "SÁBADO, 26 DE DEZEMBRO". */
export function formatLongDateUpper(date: Date): string {
  return `${WEEKDAYS_LONG_SUN[date.getDay()]}, ${date.getDate()} de ${
    MONTHS_LONG[date.getMonth()]
  }`.toUpperCase();
}

/** Ex.: "26 de dezembro". */
export function formatLongDate(date: Date): string {
  return `${date.getDate()} de ${MONTHS_LONG[date.getMonth()]}`;
}

/** Ex.: "21–27 dez 2026" ou "28 dez 2026 – 03 jan 2027". */
export function formatWeekRange(start: Date): string {
  const end = addDays(start, 6);
  const startMonth = MONTHS_SHORT[start.getMonth()];
  const endMonth = MONTHS_SHORT[end.getMonth()];
  if (start.getFullYear() === end.getFullYear()) {
    if (start.getMonth() === end.getMonth()) {
      return `${pad2(start.getDate())}–${pad2(end.getDate())} ${startMonth} ${start.getFullYear()}`;
    }
    return `${pad2(start.getDate())} ${startMonth} – ${pad2(end.getDate())} ${endMonth} ${end.getFullYear()}`;
  }
  return `${pad2(start.getDate())} ${startMonth} ${start.getFullYear()} – ${pad2(end.getDate())} ${endMonth} ${end.getFullYear()}`;
}

/** Ex.: "Semana · 21–27 dez 2026". */
export function formatWeekTitle(start: Date): string {
  return `Semana · ${formatWeekRange(start)}`;
}

/** Rótulo curto de data relativa ao dia atual: Hoje, Amanhã, Ontem ou DD/MM. */
export function formatRelativeDateLabel(dateOrIso: Date | string, now = new Date()): string {
  const date = typeof dateOrIso === 'string' ? parseISODate(dateOrIso) : dateOrIso;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round(
    (new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - today.getTime()) /
      86400000
  );
  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Amanhã';
  if (diffDays === -1) return 'Ontem';
  return formatDayMonth(date);
}

export function greetingForHour(hour: number): string {
  if (hour < 12) return 'Bom dia.';
  if (hour < 18) return 'Boa tarde.';
  return 'Boa noite.';
}

export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(totalMinutes)));
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}

export function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseISODate(value);
  return toISODate(date) === value;
}
