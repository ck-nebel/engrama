import { describe, expect, it } from 'vitest';
import { easeDelta, initialSm2State, needsRedrill, simulate, sm2, type Quality } from '../../src/modules/srs/sm2.js';

describe('SM-2', () => {
  it('começa com EF 2,5 e intervalos 1 → 6 → I×EF', () => {
    const r = simulate([4, 4, 4, 4]);
    expect(r.map((x) => x.intervalDays)).toEqual([1, 6, 15, 38]);
    expect(r.every((x) => x.easeFactor === 2.5)).toBe(true);
    expect(r.map((x) => x.repetitions)).toEqual([1, 2, 3, 4]);
  });

  it('nota 5 aumenta o EF em 0,1 e arredonda o intervalo para cima', () => {
    const r = simulate([5, 5, 5, 5]);
    expect(r.map((x) => x.easeFactor)).toEqual([2.6, 2.7, 2.8, 2.9]);
    // I(3) = ceil(6 × 2,7) = ceil(16,2) = 17 ; I(4) = ceil(17 × 2,8) = ceil(47,6) = 48
    expect(r.map((x) => x.intervalDays)).toEqual([1, 6, 17, 48]);
  });

  it('usa o EF anterior ao ajuste para calcular o intervalo', () => {
    const r = simulate([3, 3, 3]);
    expect(r.map((x) => x.easeFactor)).toEqual([2.36, 2.22, 2.08]);
    // I(3) = ceil(6 × 2,22) = ceil(13,32) = 14
    expect(r.map((x) => x.intervalDays)).toEqual([1, 6, 14]);
  });

  it('tabela de variações do EF por nota', () => {
    const deltas = ([0, 1, 2, 3, 4, 5] as Quality[]).map((q) => Math.round(easeDelta(q) * 100) / 100);
    expect(deltas).toEqual([-0.8, -0.54, -0.32, -0.14, 0, 0.1]);
  });

  it('nota < 3 reinicia as repetições (intervalo de 1 dia) sem reiniciar o EF', () => {
    const before = { repetitions: 4, easeFactor: 2.5, intervalDays: 38 };
    for (const q of [0, 1, 2] as Quality[]) {
      const r = sm2(before, q);
      expect(r.passed).toBe(false);
      expect(r.repetitions).toBe(0);
      expect(r.intervalDays).toBe(1);
      expect(r.easeFactor).toBeLessThan(2.5);
      expect(r.easeFactor).toBeGreaterThanOrEqual(1.3);
    }
    // depois da falha, recomeça em 1 → 6
    const after = simulate([1, 4, 4], before);
    expect(after.map((x) => x.intervalDays)).toEqual([1, 1, 6]);
  });

  it('o EF nunca fica abaixo de 1,3', () => {
    const r = simulate([0, 0, 0, 0, 0]);
    expect(r.at(-1)!.easeFactor).toBe(1.3);
    const s = sm2({ repetitions: 5, easeFactor: 1.3, intervalDays: 10 }, 3);
    expect(s.easeFactor).toBe(1.3);
    expect(s.intervalDays).toBe(13);
  });

  it('evita erros de ponto flutuante (6 × 2,5 = 15, não 16)', () => {
    const r = sm2({ repetitions: 2, easeFactor: 2.5, intervalDays: 6 }, 4);
    expect(r.intervalDays).toBe(15);
  });

  it('rejeita notas fora da escala 0–5', () => {
    expect(() => sm2(initialSm2State(), 6 as Quality)).toThrow(RangeError);
    expect(() => sm2(initialSm2State(), -1 as Quality)).toThrow(RangeError);
    expect(() => sm2(initialSm2State(), 2.5 as Quality)).toThrow(RangeError);
  });

  it('re-drill: notas abaixo de 4 são repetidas na mesma sessão (passo 7)', () => {
    expect([0, 1, 2, 3, 4, 5].map((q) => needsRedrill(q as Quality))).toEqual([true, true, true, true, false, false]);
  });
});
