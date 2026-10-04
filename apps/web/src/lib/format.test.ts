import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cn,
  firstName,
  formatDue,
  formatDuration,
  formatInterval,
  formatInviteCode,
  formatPercent,
  normalizeInviteCode,
  pluralize,
} from './format';

describe('cn', () => {
  it('remove valores falsos e resolve conflitos do Tailwind (a última classe vence)', () => {
    expect(cn('px-2', false, null, undefined, 'px-4')).toBe('px-4');
    expect(cn('w-full', 'w-20')).toBe('w-20');
  });

  it('reconhece a sombra personalizada "card" como classe de sombra', () => {
    expect(cn('shadow-sm', 'shadow-card')).toBe('shadow-card');
  });
});

describe('formatInterval', () => {
  it.each([
    [0, '—'],
    [1, '1 dia'],
    [6, '6 dias'],
    [29, '29 dias'],
    [30, '1 mês'],
    [75, '3 meses'],
    [400, '1,1 anos'],
  ])('%i dia(s) → %s', (days, expected) => {
    expect(formatInterval(days)).toBe(expected);
  });
});

describe('formatPercent', () => {
  it('usa vírgula decimal e trata valores ausentes', () => {
    expect(formatPercent(0.8567, 1)).toBe('85,7%');
    expect(formatPercent(1)).toBe('100%');
    expect(formatPercent(null)).toBe('—');
    expect(formatPercent(Number.NaN)).toBe('—');
  });
});

describe('formatDuration', () => {
  it('escolhe a unidade adequada', () => {
    expect(formatDuration(12_400)).toBe('12 s');
    expect(formatDuration(5 * 60_000)).toBe('5 min');
    expect(formatDuration(95 * 60_000)).toBe('1 h 35 min');
  });
});

describe('pluralize e firstName', () => {
  it('flexiona pelo número', () => {
    expect(pluralize(1, 'pergunta', 'perguntas')).toBe('1 pergunta');
    expect(pluralize(1200, 'pergunta', 'perguntas')).toBe('1.200 perguntas');
  });

  it('extrai o primeiro nome', () => {
    expect(firstName('  Erick Pereira Camargo ')).toBe('Erick');
  });
});

describe('código de convite dos grupos', () => {
  it('exibe em dois blocos e aceita o que o estudante digitar', () => {
    expect(formatInviteCode('ABCDEFGH')).toBe('ABCD-EFGH');
    expect(formatInviteCode('ABC')).toBe('ABC');
    expect(normalizeInviteCode(' abcd-efgh ')).toBe('ABCDEFGH');
    expect(normalizeInviteCode('ABCD – EFGH')).toBe('ABCDEFGH');
    expect(normalizeInviteCode(formatInviteCode('K7M2QX9P'))).toBe('K7M2QX9P');
  });
});

describe('formatDue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 10, 15, 0, 0)); // 10/03/2026, 15h (horário local)
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('trata atrasadas como "hoje" e descreve datas futuras', () => {
    expect(formatDue(null)).toBe('—');
    expect(formatDue(new Date(2026, 2, 8))).toBe('hoje');
    expect(formatDue(new Date(2026, 2, 10, 23, 0))).toBe('hoje');
    expect(formatDue(new Date(2026, 2, 11, 9, 0))).toBe('amanhã');
    expect(formatDue(new Date(2026, 2, 16, 9, 0))).toBe('em 6 dias');
    expect(formatDue(new Date(2026, 2, 31, 9, 0))).toBe('em 3 semanas');
    expect(formatDue(new Date(2026, 5, 10, 9, 0))).toBe('em 3 meses');
  });
});
