import { describe, expect, it } from 'vitest';
import { redrillInsertIndex } from './srs';

const card = (materialId: string, topic: string) => ({ materialId, topic });

describe('redrillInsertIndex', () => {
  it('reinsere a pergunta pelo menos três posições à frente', () => {
    const queue = [card('a', 't1'), card('b', 't2'), card('c', 't3'), card('d', 't4'), card('e', 't5'), card('f', 't6')];
    expect(redrillInsertIndex(queue, 0, card('x', 'novo'))).toBe(4);
  });

  it('evita ficar ao lado de outra pergunta do mesmo material e tópico', () => {
    const queue = [card('a', 't1'), card('b', 't2'), card('c', 't3'), card('m', 'Tema'), card('e', 't5'), card('f', 't6')];
    // Posição 4 ficaria logo depois de m/"Tema" (diferença só de maiúsculas e espaços): pula para 5.
    expect(redrillInsertIndex(queue, 0, card('m', ' tema '))).toBe(5);
  });

  it('vai para o fim da fila quando não há espaço suficiente', () => {
    const queue = [card('a', 't1'), card('b', 't2')];
    expect(redrillInsertIndex(queue, 1, card('x', 'y'))).toBe(2);
    expect(redrillInsertIndex([], 0, card('x', 'y'))).toBe(0);
  });
});
