import { describe, expect, it } from 'vitest';
import { suggestQuality } from '../../src/modules/srs/quality.js';
import { averageRetrievability, cardRetrievability, maturity, retrievability } from '../../src/modules/srs/retention.js';

const DAY = 86_400_000;

describe('retenção estimada', () => {
  it('é 100% logo após a revisão e 90% quando decorre um intervalo igual à estabilidade', () => {
    expect(retrievability(0, 10)).toBe(1);
    expect(retrievability(10, 10)).toBeCloseTo(0.9, 10);
    expect(retrievability(1, 1)).toBeCloseTo(0.9, 10);
  });

  it('decresce monotonicamente com o tempo', () => {
    const values = [0, 1, 5, 10, 30, 100].map((t) => retrievability(t, 6));
    for (let i = 1; i < values.length; i++) expect(values[i]!).toBeLessThan(values[i - 1]!);
  });

  it('ignora cartões novos e calcula a média dos demais', () => {
    const now = new Date('2026-10-01T12:00:00Z');
    const cards = [
      { lastReviewedAt: null, intervalDays: 0 },
      { lastReviewedAt: new Date(now.getTime() - 6 * DAY), intervalDays: 6 },
      { lastReviewedAt: now, intervalDays: 15 },
    ];
    expect(cardRetrievability(cards[0]!, now)).toBeNull();
    expect(averageRetrievability(cards, now)).toBeCloseTo((0.9 + 1) / 2, 6);
    expect(averageRetrievability([cards[0]!], now)).toBeNull();
  });

  it('classifica a maturidade do cartão', () => {
    expect(maturity({ lastReviewedAt: null, intervalDays: 0 })).toBe('new');
    expect(maturity({ lastReviewedAt: new Date(), intervalDays: 1 })).toBe('learning');
    expect(maturity({ lastReviewedAt: new Date(), intervalDays: 15 })).toBe('young');
    expect(maturity({ lastReviewedAt: new Date(), intervalDays: 30 })).toBe('mature');
  });
});

describe('sugestão de nota', () => {
  it('desistência sugere 0 e erro sugere 1', () => {
    expect(suggestQuality({ type: 'multiple_choice', isCorrect: null, gaveUp: true })).toBe(0);
    expect(suggestQuality({ type: 'multiple_choice', isCorrect: false, responseTimeMs: 3000 })).toBe(1);
  });

  it('sem correção automática não sugere nada', () => {
    expect(suggestQuality({ type: 'short_answer', isCorrect: null })).toBeNull();
  });

  it('acerto rápido sugere 5, hesitante 4, lento 3', () => {
    const base = { type: 'multiple_choice' as const, isCorrect: true, questionLength: 110 };
    expect(suggestQuality({ ...base, responseTimeMs: 5_000 })).toBe(5);
    expect(suggestQuality({ ...base, responseTimeMs: 25_000 })).toBe(4);
    expect(suggestQuality({ ...base, responseTimeMs: 90_000 })).toBe(3);
  });

  it('crédito parcial em respostas abertas', () => {
    const base = { type: 'short_answer' as const, isCorrect: false, responseTimeMs: 20_000 };
    expect(suggestQuality({ ...base, gradingScore: 0.1 })).toBe(1);
    expect(suggestQuality({ ...base, gradingScore: 0.4 })).toBe(2);
    expect(suggestQuality({ ...base, gradingScore: 0.6 })).toBe(3);
    expect(suggestQuality({ ...base, isCorrect: true, gradingScore: 0.95 })).toBe(5);
  });
});
