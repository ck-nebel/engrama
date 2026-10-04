/**
 * Sugestão automática da nota SM-2 (0–5) a partir da correção da resposta e
 * do tempo de resposta. O estudante sempre confirma (ou ajusta) a nota — a
 * autoavaliação exercita a metacognição, cuja falha ("ilusão de competência")
 * é apontada por Roediger e Karpicke (2006).
 */
import type { QuestionType } from '../../db/schema.js';
import type { Quality } from './sm2.js';

export interface QualityInput {
  type: QuestionType;
  /** null = não corrigido automaticamente (o estudante apenas revelou a resposta). */
  isCorrect: boolean | null;
  /** 0–1 para respostas abertas corrigidas por LLM/heurística. */
  gradingScore?: number | null;
  gaveUp?: boolean;
  responseTimeMs?: number | null;
  /** Tamanho do enunciado (caracteres), para descontar o tempo de leitura. */
  questionLength?: number;
}

/** Tempo esperado de leitura do enunciado (≈ 200 palavras/min, 5,5 caracteres/palavra). */
export function readingTimeMs(chars: number): number {
  return (chars / 5.5 / 200) * 60_000;
}

export function suggestQuality(input: QualityInput): Quality | null {
  if (input.gaveUp) return 0;
  if (input.isCorrect === null && (input.gradingScore === null || input.gradingScore === undefined)) return null;

  // Respostas abertas com crédito parcial
  if (input.type === 'short_answer' && typeof input.gradingScore === 'number') {
    const s = input.gradingScore;
    if (s < 0.2) return 1;
    if (s < 0.5) return 2;
    if (s < 0.8) return 3;
  } else if (input.isCorrect === false) {
    return 1;
  }

  // Resposta correta: a nota depende da fluência (tempo de resposta)
  const rt = input.responseTimeMs;
  if (rt === null || rt === undefined || rt <= 0) return 4;
  const base = readingTimeMs(input.questionLength ?? 120);
  const allowance = input.type === 'short_answer' ? 25_000 : input.type === 'true_false' ? 6_000 : 10_000;
  const fluent = base + allowance;
  if (rt <= fluent) return 5;
  if (rt <= fluent * 2.5) return 4;
  return 3;
}

export const QUALITY_LABELS: Record<Quality, { short: string; description: string }> = {
  0: { short: 'Branco', description: 'Não lembrei de nada.' },
  1: { short: 'Errei', description: 'Errei, mas reconheci a resposta ao vê-la.' },
  2: { short: 'Quase', description: 'Errei, mas a resposta parecia fácil de lembrar.' },
  3: { short: 'Difícil', description: 'Acertei com muita dificuldade.' },
  4: { short: 'Bom', description: 'Acertei após alguma hesitação.' },
  5: { short: 'Fácil', description: 'Acertei com facilidade.' },
};
