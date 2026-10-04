/**
 * Divisão do material em blocos que cabem com folga no contexto do LLM.
 * Os blocos respeitam parágrafos (e, se preciso, frases), preservando o
 * sentido de cada trecho. As perguntas são distribuídas entre os blocos
 * proporcionalmente ao tamanho, para cobrir o texto inteiro.
 */
import { countWords, splitSentences } from '../../lib/text.js';

export interface TextChunk {
  index: number;
  text: string;
  wordCount: number;
}

export const DEFAULT_CHUNK_WORDS = 1800;
/** Máximo de perguntas pedidas ao LLM em uma única chamada. */
export const MAX_QUESTIONS_PER_CALL = 12;

export function chunkText(text: string, maxWords = DEFAULT_CHUNK_WORDS): TextChunk[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  // Parágrafos gigantes são quebrados em grupos de frases.
  const units: string[] = [];
  for (const p of paragraphs) {
    if (countWords(p) <= maxWords) {
      units.push(p);
      continue;
    }
    let buf: string[] = [];
    let words = 0;
    for (const s of splitSentences(p)) {
      const w = countWords(s);
      if (words + w > maxWords && buf.length > 0) {
        units.push(buf.join(' '));
        buf = [];
        words = 0;
      }
      buf.push(s);
      words += w;
    }
    if (buf.length) units.push(buf.join(' '));
  }

  const chunks: TextChunk[] = [];
  let current: string[] = [];
  let currentWords = 0;
  const flush = () => {
    if (current.length === 0) return;
    const t = current.join('\n\n');
    chunks.push({ index: chunks.length, text: t, wordCount: countWords(t) });
    current = [];
    currentWords = 0;
  };
  for (const u of units) {
    const w = countWords(u);
    if (currentWords + w > maxWords && current.length > 0) flush();
    current.push(u);
    currentWords += w;
  }
  flush();

  // Evita um último bloco minúsculo: junta ao anterior se couber com folga.
  if (chunks.length >= 2) {
    const last = chunks[chunks.length - 1]!;
    const prev = chunks[chunks.length - 2]!;
    if (last.wordCount < maxWords * 0.2 && prev.wordCount + last.wordCount <= maxWords * 1.2) {
      prev.text = `${prev.text}\n\n${last.text}`;
      prev.wordCount += last.wordCount;
      chunks.pop();
    }
  }
  return chunks;
}

/**
 * Quantas perguntas gerar em cada bloco. Proporcional ao número de palavras;
 * quando há menos perguntas do que blocos, escolhe blocos espaçados ao longo
 * do texto (em vez de concentrar tudo no início).
 */
export function allocateAcrossChunks(total: number, chunks: readonly TextChunk[]): number[] {
  const n = chunks.length;
  if (n === 0 || total <= 0) return chunks.map(() => 0);
  if (total < n) {
    const out = chunks.map(() => 0);
    for (let i = 0; i < total; i++) out[Math.floor(((i + 0.5) * n) / total)]! += 1;
    return out;
  }
  const words = chunks.reduce((s, c) => s + Math.max(1, c.wordCount), 0);
  const exact = chunks.map((c) => (Math.max(1, c.wordCount) / words) * total);
  const out = exact.map((v) => Math.max(1, Math.floor(v)));
  let assigned = out.reduce((a, b) => a + b, 0);
  const byRemainder = exact.map((v, i) => ({ i, rem: v - Math.floor(v) })).sort((a, b) => b.rem - a.rem);
  let j = 0;
  while (assigned < total) {
    out[byRemainder[j % n]!.i]! += 1;
    assigned++;
    j++;
  }
  // Se o mínimo de 1 por bloco estourou o total, remove dos maiores.
  while (assigned > total) {
    const iMax = out.indexOf(Math.max(...out));
    out[iMax]! -= 1;
    assigned--;
  }
  return out;
}

/** Divide uma quantidade em lotes de no máximo `max`. */
export function batches(count: number, max = MAX_QUESTIONS_PER_CALL): number[] {
  const out: number[] = [];
  let left = count;
  const parts = Math.ceil(count / max);
  for (let i = parts; i > 0; i--) {
    const b = Math.ceil(left / i);
    out.push(b);
    left -= b;
  }
  return out;
}
