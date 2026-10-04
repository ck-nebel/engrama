import { describe, expect, it } from 'vitest';
import { seededRng } from '../../src/lib/random.js';
import { adjacentSameRatio, interleave, interleaveCards, redrillInsertIndex } from '../../src/modules/srs/interleave.js';

const make = (materialId: string, topic: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `${materialId}-${topic}-${i}`, materialId, topic }));

describe('intercalação', () => {
  it('nunca coloca dois itens do mesmo grupo lado a lado quando isso é possível', () => {
    const rng = seededRng(42);
    for (let trial = 0; trial < 50; trial++) {
      const items = [...make('A', 't', 5), ...make('B', 't', 4), ...make('C', 't', 3)];
      const out = interleave(items, (x) => x.materialId, rng);
      expect(out).toHaveLength(items.length);
      expect(new Set(out.map((x) => x.id)).size).toBe(items.length);
      expect(adjacentSameRatio(out, (x) => x.materialId)).toBe(0);
    }
  });

  it('com um grupo dominante, minimiza as repetições adjacentes', () => {
    const items = [...make('A', 't', 8), ...make('B', 't', 2)];
    const out = interleave(items, (x) => x.materialId, seededRng(1));
    // 8 A e 2 B: no melhor caso A B A B A A A A A A → 5 pares iguais (de 9)
    const sameAdjacent = adjacentSameRatio(out, (x) => x.materialId) * (out.length - 1);
    expect(sameAdjacent).toBe(5);
    expect(out[0]!.materialId).toBe('A');
  });

  it('intercala tópicos dentro de um único material', () => {
    const cards = [...make('M', 'Mitose', 4), ...make('M', 'Meiose', 4), ...make('M', 'DNA', 4)];
    const out = interleaveCards(cards, seededRng(7));
    expect(adjacentSameRatio(out, (c) => c.topic)).toBe(0);
  });

  it('intercala materiais diferentes em dois níveis', () => {
    const cards = [
      ...make('Bio', 'Mitose', 3),
      ...make('Bio', 'Meiose', 3),
      ...make('Hist', 'Brasil Colônia', 3),
      ...make('Hist', 'Império', 3),
      ...make('Mat', 'Frações', 2),
    ];
    const out = interleaveCards(cards, seededRng(3));
    expect(adjacentSameRatio(out, (c) => c.materialId)).toBe(0);
    expect(out).toHaveLength(cards.length);
  });

  it('é determinística com a mesma semente', () => {
    const cards = [...make('A', 'x', 3), ...make('B', 'y', 3), ...make('C', 'z', 3)];
    const a = interleaveCards(cards, seededRng(99)).map((c) => c.id);
    const b = interleaveCards(cards, seededRng(99)).map((c) => c.id);
    expect(a).toEqual(b);
  });

  it('reinsere cartões de re-drill à frente, longe de vizinhos do mesmo tópico', () => {
    const queue = [
      { materialId: 'A', topic: 'x' },
      { materialId: 'B', topic: 'y' },
      { materialId: 'A', topic: 'x' },
      { materialId: 'C', topic: 'z' },
      { materialId: 'B', topic: 'y' },
      { materialId: 'C', topic: 'z' },
    ];
    const card = { materialId: 'A', topic: 'x' };
    const idx = redrillInsertIndex(queue, 0, card, 2);
    expect(idx).toBeGreaterThanOrEqual(3);
    const prev = queue[idx - 1];
    const next = queue[idx];
    expect(prev?.topic === 'x' && prev?.materialId === 'A').toBe(false);
    expect(next?.topic === 'x' && next?.materialId === 'A').toBe(false);
    expect(redrillInsertIndex(queue, 5, card)).toBe(6);
  });
});
