/**
 * Intercalação (interleaving) da fila de revisão.
 *
 * Rohrer e Taylor (2007) mostraram que misturar tipos de problemas na prática
 * ("Mixers") produz retenção muito superior à prática em blocos ("Blockers"),
 * porque obriga o estudante a discriminar QUAL conhecimento se aplica a cada
 * questão. Aqui, perguntas de materiais (e tópicos) diferentes são alternadas
 * de modo que, sempre que possível, duas perguntas consecutivas nunca venham
 * do mesmo material — e, dentro de um material, do mesmo tópico.
 *
 * Algoritmo: guloso "mais restante primeiro, nunca igual ao anterior". A cada
 * passo escolhe-se, entre os grupos diferentes do último usado, aquele com
 * mais itens restantes (empates resolvidos aleatoriamente). Essa estratégia é
 * ótima para evitar repetições adjacentes: só haverá dois itens seguidos do
 * mesmo grupo se esse grupo tiver mais da metade dos itens.
 */
import { defaultRng, shuffle, type Rng } from '../../lib/random.js';

export function interleave<T>(items: readonly T[], keyOf: (item: T) => string, rng: Rng = defaultRng): T[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  if (groups.size <= 1) return [...items];

  const queues = [...groups.entries()].map(([key, list]) => ({ key, list: [...list], idx: 0 }));
  const result: T[] = [];
  let lastKey: string | null = null;

  while (result.length < items.length) {
    const available = queues.filter((q) => q.idx < q.list.length);
    const different = available.filter((q) => q.key !== lastKey);
    const pool = different.length > 0 ? different : available;
    const maxRemaining = Math.max(...pool.map((q) => q.list.length - q.idx));
    const top = pool.filter((q) => q.list.length - q.idx === maxRemaining);
    const chosen = top[Math.floor(rng() * top.length)]!;
    result.push(chosen.list[chosen.idx++]!);
    lastKey = chosen.key;
  }
  return result;
}

export interface InterleavableCard {
  materialId: string;
  topic: string;
}

/**
 * Intercalação em dois níveis: primeiro os tópicos dentro de cada material,
 * depois os materiais entre si. Com um único material, a fila alterna tópicos.
 */
export function interleaveCards<T extends InterleavableCard>(cards: readonly T[], rng: Rng = defaultRng): T[] {
  const byMaterial = new Map<string, T[]>();
  for (const c of cards) {
    const list = byMaterial.get(c.materialId);
    if (list) list.push(c);
    else byMaterial.set(c.materialId, [c]);
  }
  const ordered: T[] = [];
  for (const list of byMaterial.values()) {
    ordered.push(...interleave(shuffle(list, rng), (c) => normalizeTopic(c.topic), rng));
  }
  return interleave(ordered, (c) => c.materialId, rng);
}

export function normalizeTopic(topic: string): string {
  return topic.trim().toLowerCase();
}

/** Métrica usada nos testes/relatórios: fração de pares adjacentes do mesmo grupo. */
export function adjacentSameRatio<T>(items: readonly T[], keyOf: (item: T) => string): number {
  if (items.length < 2) return 0;
  let same = 0;
  for (let i = 1; i < items.length; i++) if (keyOf(items[i]!) === keyOf(items[i - 1]!)) same++;
  return same / (items.length - 1);
}

/**
 * Posição para reinserir um cartão que precisa ser repetido na mesma sessão
 * (re-drill), evitando que ele reapareça imediatamente e respeitando a
 * intercalação: procura, a partir de `minGap` posições à frente, o primeiro
 * ponto em que os vizinhos sejam de outro material/tópico.
 */
export function redrillInsertIndex<T extends InterleavableCard>(
  queue: readonly T[],
  currentIndex: number,
  card: T,
  minGap = 3,
): number {
  const start = Math.min(queue.length, currentIndex + 1 + minGap);
  const conflicts = (i: number) => {
    const prev = queue[i - 1];
    const next = queue[i];
    const clash = (o?: T) => !!o && o.materialId === card.materialId && normalizeTopic(o.topic) === normalizeTopic(card.topic);
    return clash(prev) || clash(next);
  };
  for (let i = start; i <= queue.length; i++) if (!conflicts(i)) return i;
  return queue.length;
}
