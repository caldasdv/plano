import { describe, expect, it } from 'vitest';
import { parseQuickSession } from './quickSessionParser';
import type { Subject } from '../api/types';
import { SUBJECTS } from '../test/fixtures';

const reference = new Date(2026, 11, 26); // sábado, 26/12/2026

describe('parseQuickSession', () => {
  it('retorna vazio para entrada vazia ou só espaços', () => {
    for (const input of ['', '   ']) {
      const parsed = parseQuickSession(input, SUBJECTS, reference);
      expect(parsed).toMatchObject({
        subjectId: null,
        subjectName: null,
        durationMinutes: null,
        date: null,
        time: null,
        goal: '',
        hasAnyField: false,
      });
    }
  });

  it('interpreta disciplina, duração em minutos, data relativa e horário', () => {
    const parsed = parseQuickSession('Banco de Dados 45 min amanhã 18h', SUBJECTS, reference);
    expect(parsed.subjectId).toBe('s1');
    expect(parsed.subjectName).toBe('Banco de Dados');
    expect(parsed.durationMinutes).toBe(45);
    expect(parsed.date).toBe('2026-12-27');
    expect(parsed.time).toBe('18:00');
    expect(parsed.goal).toBe('');
    expect(parsed.hasAnyField).toBe(true);
  });

  it('interpreta 1h30 como duração e 18h30 como horário', () => {
    const parsed = parseQuickSession('banco de dados 1h30 hoje 18h30', SUBJECTS, reference);
    expect(parsed.subjectId).toBe('s1');
    expect(parsed.durationMinutes).toBe(90);
    expect(parsed.date).toBe('2026-12-26');
    expect(parsed.time).toBe('18:30');
  });

  it('interpreta 2h como duração e 09:15 como horário', () => {
    const parsed = parseQuickSession('calculo 2h segunda 09:15', SUBJECTS, reference);
    expect(parsed.subjectId).toBe('s2');
    expect(parsed.subjectName).toBe('Cálculo I');
    expect(parsed.durationMinutes).toBe(120);
    expect(parsed.date).toBe('2026-12-28');
    expect(parsed.time).toBe('09:15');
  });

  it('casa disciplina sem acento e por palavra significativa', () => {
    expect(parseQuickSession('CALCULO 30min', SUBJECTS, reference).subjectId).toBe('s2');
    expect(parseQuickSession('banco 45 min', SUBJECTS, reference).subjectId).toBe('s1');
  });

  it('interpreta data DD/MM, horário com h e mantém o objetivo restante', () => {
    const parsed = parseQuickSession(
      'Banco de Dados 27/12 19h revisar joins',
      SUBJECTS,
      reference
    );
    expect(parsed.subjectId).toBe('s1');
    expect(parsed.durationMinutes).toBeNull();
    expect(parsed.date).toBe('2026-12-27');
    expect(parsed.time).toBe('19:00');
    expect(parsed.goal).toBe('revisar joins');
  });

  it('interpreta dia da semana como próxima ocorrência', () => {
    const parsed = parseQuickSession('domingo 10h30', SUBJECTS, reference);
    expect(parsed.date).toBe('2026-12-27');
    expect(parsed.time).toBe('10:30');
  });

  it('aceita entrada parcial sem inventar campos ausentes', () => {
    const onlySubject = parseQuickSession('Banco de Dados', SUBJECTS, reference);
    expect(onlySubject.subjectId).toBe('s1');
    expect(onlySubject.durationMinutes).toBeNull();
    expect(onlySubject.date).toBeNull();
    expect(onlySubject.time).toBeNull();
    expect(onlySubject.goal).toBe('');
    expect(onlySubject.hasAnyField).toBe(true);

    const onlyDuration = parseQuickSession('45 min', SUBJECTS, reference);
    expect(onlyDuration.subjectId).toBeNull();
    expect(onlyDuration.durationMinutes).toBe(45);
    expect(onlyDuration.date).toBeNull();
    expect(onlyDuration.time).toBeNull();
    expect(onlyDuration.hasAnyField).toBe(true);
  });

  it('não interpreta nada quando o texto não tem campos reconhecidos', () => {
    const parsed = parseQuickSession('revisar resumo de normalização', SUBJECTS, reference);
    expect(parsed.subjectId).toBeNull();
    expect(parsed.durationMinutes).toBeNull();
    expect(parsed.date).toBeNull();
    expect(parsed.time).toBeNull();
    expect(parsed.goal).toBe('revisar resumo de normalização');
    expect(parsed.hasAnyField).toBe(false);
  });

  it('funciona com lista de disciplinas vazia', () => {
    const subjects: Subject[] = [];
    const parsed = parseQuickSession('45 min amanhã 18h', subjects, reference);
    expect(parsed.subjectId).toBeNull();
    expect(parsed.durationMinutes).toBe(45);
    expect(parsed.date).toBe('2026-12-27');
    expect(parsed.time).toBe('18:00');
  });
});
