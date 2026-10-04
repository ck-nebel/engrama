import type { Card } from '../../db/schema.js';
import { cardRetrievability, maturity } from '../srs/retention.js';

/** Cartão completo, para a tela de gerenciamento de perguntas. */
export function toCardDto(c: Card, now = new Date()) {
  return {
    id: c.id,
    materialId: c.materialId,
    origin: c.origin,
    type: c.type,
    bloomLevel: c.bloomLevel,
    difficulty: c.difficulty,
    topic: c.topic,
    question: c.question,
    options: c.options,
    correctOption: c.correctOption,
    answer: c.answer,
    keyPoints: c.keyPoints,
    explanation: c.explanation,
    sourceExcerpt: c.sourceExcerpt,
    fidelityScore: c.fidelityScore,
    status: c.status,
    flagged: c.flagged,
    flagReason: c.flagReason,
    srs: {
      repetitions: c.repetitions,
      easeFactor: c.easeFactor,
      intervalDays: c.intervalDays,
      dueAt: c.dueAt,
      lastReviewedAt: c.lastReviewedAt,
      reviewCount: c.reviewCount,
      lapses: c.lapses,
      maturity: maturity(c),
      retrievability: cardRetrievability(c, now),
    },
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

/**
 * Cartão como enviado para a sessão de estudo: SEM resposta, explicação ou
 * trecho de origem — eles só são revelados depois da tentativa de recuperação.
 */
export function toStudyCardDto(c: Card, materialTitle: string) {
  return {
    id: c.id,
    materialId: c.materialId,
    materialTitle,
    type: c.type,
    bloomLevel: c.bloomLevel,
    difficulty: c.difficulty,
    topic: c.topic,
    question: c.question,
    options: c.options,
    isNew: c.lastReviewedAt === null,
  };
}

export type CardDto = ReturnType<typeof toCardDto>;
export type StudyCardDto = ReturnType<typeof toStudyCardDto>;
