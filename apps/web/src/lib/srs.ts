/**
 * Utilitários de revisão no cliente. Espelham `srs/interleave.ts` do back-end:
 * um cartão que precisa ser repetido na mesma sessão (nota < 4, passo 7 do
 * SM-2) volta algumas posições à frente, longe de vizinhos do mesmo tópico.
 */
interface Interleavable {
  materialId: string;
  topic: string;
}

const norm = (t: string) => t.trim().toLowerCase();

export function redrillInsertIndex<T extends Interleavable>(
  queue: readonly T[],
  currentIndex: number,
  card: T,
  minGap = 3,
): number {
  const start = Math.min(queue.length, currentIndex + 1 + minGap);
  const clash = (o?: T) => !!o && o.materialId === card.materialId && norm(o.topic) === norm(card.topic);
  for (let i = start; i <= queue.length; i++) {
    if (!clash(queue[i - 1]) && !clash(queue[i])) return i;
  }
  return queue.length;
}
