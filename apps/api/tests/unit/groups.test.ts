import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, secureRandomCode } from '../../src/lib/random.js';
import { EMPTY_ACTIVITY, summarizeActivity, summarizeGroup, type MemberActivity } from '../../src/modules/groups/activity.js';
import { normalizeInviteCode } from '../../src/modules/groups/groups.service.js';

describe('código de convite', () => {
  it('normaliza o que foi digitado: caixa, espaços e hífens (inclusive travessões)', () => {
    expect(normalizeInviteCode('abcd-efgh')).toBe('ABCDEFGH');
    expect(normalizeInviteCode('  AbCd  eFgH ')).toBe('ABCDEFGH');
    expect(normalizeInviteCode('ABCD–EFGH')).toBe('ABCDEFGH');
    expect(normalizeInviteCode('AB-CD EF-GH')).toBe('ABCDEFGH');
  });

  it('gera códigos de 8 caracteres sem símbolos ambíguos (0/O, 1/I)', () => {
    const codes = Array.from({ length: 300 }, () => secureRandomCode(8));
    for (const c of codes) {
      expect(c).toHaveLength(8);
      for (const ch of c) expect(CODE_ALPHABET).toContain(ch);
    }
    expect(CODE_ALPHABET).not.toMatch(/[01IO]/);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe('resumo de atividade do membro', () => {
  const today = '2026-10-10';

  it('conta os dias da semana (últimos 7 dias de estudo), as revisões, os acertos e a sequência atual', () => {
    const a = summarizeActivity(
      [
        { day: '2026-09-20', reviews: 0, passed: 0 }, // fora da semana
        { day: '2026-10-03', reviews: 0, passed: 0 }, // fora da semana (8º dia contando hoje)
        { day: '2026-10-04', reviews: 0, passed: 0 }, // 1º dia da janela; só repetições/prática ou mais de 7×24 h atrás
        { day: '2026-10-08', reviews: 5, passed: 4 },
        { day: '2026-10-09', reviews: 3, passed: 3 },
        { day: '2026-10-10', reviews: 2, passed: 1 },
      ],
      today,
      new Date('2026-10-10T22:00:00Z'),
    );
    expect(a).toEqual({
      daysThisWeek: 4,
      reviews7d: 10,
      accuracy7d: 0.8,
      currentStreak: 3,
      lastStudiedAt: new Date('2026-10-10T22:00:00Z'),
      weekDayKeys: ['2026-10-04', '2026-10-08', '2026-10-09', '2026-10-10'],
    });
  });

  it('a sequência vale até ontem se ainda não estudou hoje e ignora dias futuros', () => {
    const a = summarizeActivity(
      [
        { day: '2026-10-08', reviews: 1, passed: 1 },
        { day: '2026-10-09', reviews: 1, passed: 0 },
        { day: '2026-10-12', reviews: 1, passed: 1 },
      ],
      today,
      null,
    );
    expect(a.currentStreak).toBe(2);
    expect(a.daysThisWeek).toBe(2);
    expect(a.accuracy7d).toBeCloseTo(2 / 3);
  });

  it('sem estudo: tudo zerado e acerto nulo', () => {
    expect(summarizeActivity([], today, null)).toEqual(EMPTY_ACTIVITY);
  });
});

describe('resumo do grupo (cooperativo)', () => {
  const member = (days: string[], reviews7d = 0): MemberActivity => ({
    ...EMPTY_ACTIVITY,
    daysThisWeek: days.length,
    reviews7d,
    weekDayKeys: days,
  });

  it('soma o esforço de todos, limitando cada um à meta', () => {
    const s = summarizeGroup(
      [
        member(['2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10'], 40),
        member(['2026-10-09', '2026-10-10'], 12),
        member([], 0),
      ],
      4,
    );
    expect(s).toEqual({
      memberCount: 3,
      membersMeetingGoal: 1,
      reviews7d: 52,
      activeDays7d: 7,
      // (4 + 2 + 0) / (3 × 4): quem passou da meta não compensa quem ficou para trás
      goalProgress: 0.5,
    });
  });

  it('dias de membros em fusos diferentes são unidos e limitados a 7', () => {
    const s = summarizeGroup(
      [
        member(['2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06']),
        member(['2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10']),
      ],
      1,
    );
    expect(s.activeDays7d).toBe(7);
    expect(s.membersMeetingGoal).toBe(2);
    expect(s.goalProgress).toBe(1);
  });

  it('grupo vazio', () => {
    expect(summarizeGroup([], 4)).toEqual({
      memberCount: 0,
      membersMeetingGoal: 0,
      reviews7d: 0,
      activeDays7d: 0,
      goalProgress: 0,
    });
  });
});
