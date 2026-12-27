import type { ClassMeeting, StudySession } from '../api/types';
import {
  addDays,
  DAY_END_MINUTES,
  DAY_START_MINUTES,
  minutesToTime,
  parseISODate,
  timeToMinutes,
  toISODate,
  weekdayIndexMon,
} from './dates';

export { DAY_END_MINUTES, DAY_START_MINUTES };

export interface FreeSlot {
  date: string;
  time: string;
}

export interface FindFreeSlotInput {
  fromDate: string;
  now: Date;
  duration: number;
  meetings: ClassMeeting[];
  sessions: StudySession[];
  excludeSessionId?: string | null;
  daysToSearch?: number;
}

interface BusyRange {
  start: number;
  end: number;
}

export function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Encontra o próximo horário livre (passo de 15 min, entre 07:00 e 22:00)
 * considerando aulas fixas e sessões pendentes já carregadas.
 */
export function findNextFreeSlot(input: FindFreeSlotInput): FreeSlot | null {
  const duration = Math.max(1, Math.round(input.duration));
  const searchStart = parseISODate(input.fromDate);
  const todayISO = toISODate(input.now);
  const nowMinutes = input.now.getHours() * 60 + input.now.getMinutes();
  const maxDays = input.daysToSearch ?? 14;

  for (let offset = 0; offset < maxDays; offset += 1) {
    const day = addDays(searchStart, offset);
    const iso = toISODate(day);
    if (iso < todayISO) continue;
    const weekday = weekdayIndexMon(day);

    const busy: BusyRange[] = [];
    for (const meeting of input.meetings) {
      if (meeting.weekday !== weekday) continue;
      busy.push({
        start: timeToMinutes(meeting.start_time),
        end: timeToMinutes(meeting.end_time),
      });
    }
    for (const session of input.sessions) {
      if (session.study_date !== iso) continue;
      if (input.excludeSessionId && session.id === input.excludeSessionId) continue;
      if (session.status === 'Concluída') continue;
      busy.push({
        start: timeToMinutes(session.study_time),
        end: timeToMinutes(session.study_time) + session.duration,
      });
    }

    let start = DAY_START_MINUTES;
    if (iso === todayISO) {
      const nextQuarter = Math.ceil(nowMinutes / 15) * 15;
      start = Math.max(start, nextQuarter);
    }

    for (let candidate = start; candidate + duration <= DAY_END_MINUTES; candidate += 15) {
      const end = candidate + duration;
      const conflict = busy.some((range) => rangesOverlap(candidate, end, range.start, range.end));
      if (!conflict) {
        return { date: iso, time: minutesToTime(candidate) };
      }
    }
  }

  return null;
}
