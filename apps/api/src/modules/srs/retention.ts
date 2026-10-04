/**
 * Estimativa de retenção (probabilidade de recordação).
 *
 * O SM-2 não possui um modelo probabilístico de memória. Para exibir a
 * "retenção estimada" prevista no projeto, adota-se a curva de esquecimento
 * de potência do FSRS (Open Spaced Repetition, 2023):
 *
 *      R(t, S) = (1 + F · t / S)^C,   F = 19/81,  C = −0,5
 *
 * em que t é o tempo decorrido desde a última revisão (dias) e S é a
 * estabilidade — o intervalo para o qual R = 90%. Como aproximação, S é o
 * intervalo atual do SM-2 (hipótese: o SM-2 agenda a revisão perto do ponto
 * em que a retenção cai para ~90%). A calibração dessa estimativa pode ser
 * verificada empiricamente comparando `predictedRecall` com os acertos
 * registrados no log de revisões.
 */
import { DAY_MS } from '../../lib/time.js';

export const FSRS_FACTOR = 19 / 81;
export const FSRS_DECAY = -0.5;
export const TARGET_RETENTION = 0.9;

export function retrievability(elapsedDays: number, stabilityDays: number): number {
  if (stabilityDays <= 0) return 0;
  const t = Math.max(0, elapsedDays);
  return Math.pow(1 + (FSRS_FACTOR * t) / stabilityDays, FSRS_DECAY);
}

export interface RetentionInput {
  lastReviewedAt: Date | null;
  intervalDays: number;
}

/** Retenção estimada de um cartão em `at`; `null` para cartões nunca revisados. */
export function cardRetrievability(card: RetentionInput, at: Date = new Date()): number | null {
  if (!card.lastReviewedAt || card.intervalDays <= 0) return null;
  const elapsed = (at.getTime() - card.lastReviewedAt.getTime()) / DAY_MS;
  return retrievability(elapsed, card.intervalDays);
}

/** Média da retenção estimada de um conjunto de cartões (ignora cartões novos). */
export function averageRetrievability(cards: RetentionInput[], at: Date = new Date()): number | null {
  let sum = 0;
  let n = 0;
  for (const c of cards) {
    const r = cardRetrievability(c, at);
    if (r !== null) {
      sum += r;
      n++;
    }
  }
  return n === 0 ? null : sum / n;
}

/** Classificação do cartão pelo estágio de aprendizagem. */
export function maturity(card: { lastReviewedAt: Date | null; intervalDays: number }): 'new' | 'learning' | 'young' | 'mature' {
  if (!card.lastReviewedAt) return 'new';
  if (card.intervalDays < 6) return 'learning';
  if (card.intervalDays < 21) return 'young';
  return 'mature';
}
