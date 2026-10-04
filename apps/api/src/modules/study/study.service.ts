/**
 * Motor das sessões de estudo.
 *
 * Fluxo de cada pergunta (projetado a partir da literatura):
 *  1. O cartão é exibido SEM a resposta: o estudante precisa tentar evocá-la
 *     (prática de recuperação — Roediger & Karpicke, 2006).
 *  2. `answerCard` corrige a tentativa (exata, por LLM ou heurística) e revela
 *     resposta, explicação e trecho do material (feedback imediato).
 *  3. O estudante confirma/ajusta a nota 0–5 sugerida (metacognição) e
 *     `rateReview` aplica o SM-2, agendando a próxima revisão.
 *  4. Notas < 4 geram repetição na mesma sessão (passo 7 do SM-2), sem
 *     alterar o agendamento.
 *
 * A fila de cada sessão é intercalada por material e por tópico
 * (Rohrer & Taylor, 2007) — ver `srs/interleave.ts`.
 */
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, sql, type SQL } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  cards,
  materials,
  reviews,
  studySessions,
  users,
  type Card,
  type GradingMethod,
  type SessionMode,
  type User,
} from '../../db/schema.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { dueDateFor, studyDayEnd, studyDayStart, studyDaysBetween } from '../../lib/time.js';
import { getOwnedCard } from '../cards/cards.service.js';
import { toStudyCardDto } from '../cards/card.dto.js';
import { gradeShortAnswer, type Verdict } from '../grading/grading.service.js';
import { interleaveCards } from '../srs/interleave.js';
import { suggestQuality } from '../srs/quality.js';
import { cardRetrievability } from '../srs/retention.js';
import { needsRedrill, sm2, type Quality } from '../srs/sm2.js';
import { dayConfig } from '../users/user.dto.js';

export const DEFAULT_SESSION_LIMIT = 100;
export const DEFAULT_PRACTICE_LIMIT = 20;

// ---------------------------------------------------------------------------
// Resumo do dia
// ---------------------------------------------------------------------------

export async function getStudySummary(user: User, now = new Date()) {
  const cfg = dayConfig(user);
  const dayStart = studyDayStart(now, cfg).toJSDate();

  const [cardCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      due: sql<number>`count(*) filter (where ${lte(cards.dueAt, now)})::int`,
      newAvailable: sql<number>`count(*) filter (where ${isNull(cards.dueAt)})::int`,
      nextDueAt: sql<string | null>`min(${cards.dueAt}) filter (where ${gt(cards.dueAt, now)})`,
    })
    .from(cards)
    .where(and(eq(cards.userId, user.id), eq(cards.status, 'active')));

  const [today] = await db
    .select({
      answered: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.isPractice} = false and ${reviews.quality} is not null)::int`,
      reviewsDone: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.isPractice} = false and ${reviews.wasNew} = false and ${reviews.quality} is not null)::int`,
      newIntroduced: sql<number>`count(*) filter (where ${reviews.wasNew} = true and ${reviews.isRedrill} = false and ${reviews.isPractice} = false and ${reviews.quality} is not null)::int`,
      passed: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.isPractice} = false and ${reviews.quality} >= 3)::int`,
      timeMs: sql<number>`coalesce(sum(${reviews.responseTimeMs}), 0)::bigint`,
    })
    .from(reviews)
    .where(and(eq(reviews.userId, user.id), gte(reviews.answeredAt, dayStart)));

  const newLimitLeft = Math.max(0, user.newCardsPerDay - (today?.newIntroduced ?? 0));
  const reviewLimitLeft = Math.max(0, user.maxReviewsPerDay - (today?.reviewsDone ?? 0));
  const due = cardCounts?.due ?? 0;
  const newAvailable = cardCounts?.newAvailable ?? 0;

  return {
    totalActiveCards: cardCounts?.total ?? 0,
    dueCount: Math.min(due, reviewLimitLeft),
    dueTotal: due,
    newAvailable,
    newToday: Math.min(newAvailable, newLimitLeft),
    newLimitLeft,
    reviewLimitLeft,
    today: {
      answered: today?.answered ?? 0,
      newIntroduced: today?.newIntroduced ?? 0,
      passed: today?.passed ?? 0,
      studyTimeMs: Number(today?.timeMs ?? 0),
    },
    nextDueAt: cardCounts?.nextDueAt ? new Date(cardCounts.nextDueAt) : null,
    dayStartedAt: dayStart,
    dayEndsAt: studyDayEnd(now, cfg),
  };
}

// ---------------------------------------------------------------------------
// Início de sessão: seleção e intercalação da fila
// ---------------------------------------------------------------------------

export interface StartSessionInput {
  mode?: SessionMode;
  materialIds?: string[];
  limit?: number;
}

export async function startSession(user: User, input: StartSessionInput, now = new Date()) {
  const mode = input.mode ?? 'scheduled';
  const materialIds = input.materialIds?.length ? [...new Set(input.materialIds)] : null;
  if (materialIds) {
    const owned = await db
      .select({ id: materials.id })
      .from(materials)
      .where(and(eq(materials.userId, user.id), inArray(materials.id, materialIds)));
    if (owned.length !== materialIds.length) throw notFound('Material não encontrado.');
  }

  const conds: SQL[] = [eq(cards.userId, user.id), eq(cards.status, 'active')];
  if (materialIds) conds.push(inArray(cards.materialId, materialIds));
  const base = and(...conds);

  let selected: Card[] = [];
  if (mode === 'scheduled') {
    const summary = await getStudySummary(user, now);
    const limit = Math.max(1, input.limit ?? DEFAULT_SESSION_LIMIT);

    // Revisões vencidas: prioriza as de menor retenção estimada (mais "esquecidas").
    const dueCards = await db
      .select()
      .from(cards)
      .where(and(base, lte(cards.dueAt, now)));
    dueCards.sort((a, b) => (cardRetrievability(a, now) ?? 0) - (cardRetrievability(b, now) ?? 0));
    const dueSelected = dueCards.slice(0, Math.min(limit, summary.reviewLimitLeft));

    // Cartões novos, distribuídos entre materiais e tópicos (a intercalação espalha a introdução).
    const newSlots = Math.min(summary.newLimitLeft, Math.max(0, limit - dueSelected.length));
    let newSelected: Card[] = [];
    if (newSlots > 0) {
      const pool = await db
        .select()
        .from(cards)
        .where(and(base, isNull(cards.dueAt)))
        .orderBy(asc(cards.createdAt))
        .limit(1000);
      newSelected = interleaveCards(pool).slice(0, newSlots);
    }
    selected = [...dueSelected, ...newSelected];
  } else {
    // Prática livre: cartões já estudados com menor retenção estimada (não altera o agendamento).
    const limit = Math.max(1, input.limit ?? DEFAULT_PRACTICE_LIMIT);
    let pool = await db
      .select()
      .from(cards)
      .where(and(base, isNotNull(cards.lastReviewedAt)));
    if (pool.length === 0) pool = await db.select().from(cards).where(base).limit(500);
    pool.sort((a, b) => (cardRetrievability(a, now) ?? 0) - (cardRetrievability(b, now) ?? 0));
    selected = pool.slice(0, limit);
  }

  if (selected.length === 0) return { session: null, cards: [] };

  const queue = interleaveCards(selected);
  const titles = await materialTitles(queue.map((c) => c.materialId));
  const [session] = await db
    .insert(studySessions)
    .values({
      userId: user.id,
      mode,
      materialIds,
      cardIds: queue.map((c) => c.id),
      cardsPlanned: queue.length,
      startedAt: now,
    })
    .returning();

  return {
    session: session!,
    cards: queue.map((c) => toStudyCardDto(c, titles.get(c.materialId) ?? '')),
  };
}

async function materialTitles(ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await db.select({ id: materials.id, title: materials.title }).from(materials).where(inArray(materials.id, unique));
  return new Map(rows.map((r) => [r.id, r.title]));
}

export async function getOwnedSession(userId: string, sessionId: string) {
  const [s] = await db
    .select()
    .from(studySessions)
    .where(and(eq(studySessions.id, sessionId), eq(studySessions.userId, userId)))
    .limit(1);
  if (!s) throw notFound('Sessão não encontrada.');
  return s;
}

// ---------------------------------------------------------------------------
// Resposta (tentativa de recuperação + correção + feedback)
// ---------------------------------------------------------------------------

export interface AnswerInput {
  cardId: string;
  selectedOption?: number | null;
  userAnswer?: string | null;
  gaveUp?: boolean;
  responseTimeMs?: number | null;
  isRedrill?: boolean;
}

export async function answerCard(user: User, sessionId: string, input: AnswerInput, now = new Date()) {
  const session = await getOwnedSession(user.id, sessionId);
  if (session.endedAt) throw badRequest('Esta sessão já foi encerrada.');
  if (!session.cardIds.includes(input.cardId)) throw badRequest('Esta pergunta não faz parte da sessão.');
  const card = await getOwnedCard(user.id, input.cardId);
  const cfg = dayConfig(user);

  const gaveUp = Boolean(input.gaveUp);
  let isCorrect: boolean | null = null;
  let gradingMethod: GradingMethod = 'self';
  let gradingScore: number | null = null;
  let feedback: string | null = null;
  let verdict: Verdict | null = null;
  let missingPoints: string[] = [];
  const userAnswer = input.userAnswer?.trim() || null;

  if (gaveUp) {
    isCorrect = false;
    gradingScore = 0;
    verdict = 'incorrect';
  } else if (card.type === 'multiple_choice' || card.type === 'true_false') {
    const sel = input.selectedOption;
    if (sel === null || sel === undefined) throw badRequest('Escolha uma alternativa.');
    if (!card.options || !Number.isInteger(sel) || sel < 0 || sel >= card.options.length) {
      throw badRequest('Alternativa inválida.');
    }
    isCorrect = sel === card.correctOption;
    gradingMethod = 'exact';
    gradingScore = isCorrect ? 1 : 0;
    verdict = isCorrect ? 'correct' : 'incorrect';
  } else if (userAnswer) {
    const g = await gradeShortAnswer({
      question: card.question,
      expectedAnswer: card.answer,
      keyPoints: card.keyPoints,
      sourceExcerpt: card.sourceExcerpt,
      userAnswer,
    });
    isCorrect = g.verdict === 'correct';
    gradingMethod = g.method;
    gradingScore = g.score;
    feedback = g.feedback;
    verdict = g.verdict;
    missingPoints = g.missingPoints;
  }

  const suggestedQuality = suggestQuality({
    type: card.type,
    isCorrect,
    gradingScore: card.type === 'short_answer' ? gradingScore : null,
    gaveUp,
    responseTimeMs: input.responseTimeMs ?? null,
    questionLength: card.question.length + (card.options?.join(' ').length ?? 0),
  });

  const reviewedToday = card.lastReviewedAt !== null && card.lastReviewedAt >= studyDayStart(now, cfg).toJSDate();
  const isPractice = session.mode === 'practice';
  const isRedrill = !isPractice && (Boolean(input.isRedrill) || reviewedToday);
  const wasNew = card.lastReviewedAt === null && !isRedrill && !isPractice;

  const [review] = await db
    .insert(reviews)
    .values({
      userId: user.id,
      cardId: card.id,
      sessionId: session.id,
      answeredAt: now,
      isRedrill,
      isPractice,
      wasNew,
      selectedOption: input.selectedOption ?? null,
      userAnswer,
      gaveUp,
      isCorrect,
      gradingMethod,
      gradingScore,
      gradingFeedback: feedback,
      responseTimeMs: input.responseTimeMs != null ? Math.max(0, Math.round(input.responseTimeMs)) : null,
      suggestedQuality,
      predictedRecall: cardRetrievability(card, now),
      questionType: card.type,
      bloomLevel: card.bloomLevel,
      difficulty: card.difficulty,
      materialId: card.materialId,
    })
    .returning({ id: reviews.id });

  return {
    reviewId: review!.id,
    isCorrect,
    verdict,
    gradingScore,
    gradingMethod,
    feedback,
    missingPoints,
    suggestedQuality,
    isRedrill,
    isPractice,
    correctOption: card.correctOption,
    answer: card.answer,
    keyPoints: card.keyPoints,
    explanation: card.explanation,
    sourceExcerpt: card.sourceExcerpt,
  };
}

// ---------------------------------------------------------------------------
// Nota 0–5 e agendamento pelo SM-2
// ---------------------------------------------------------------------------

export async function rateReview(user: User, reviewId: string, quality: Quality, now = new Date()) {
  const [review] = await db
    .select()
    .from(reviews)
    .where(and(eq(reviews.id, reviewId), eq(reviews.userId, user.id)))
    .limit(1);
  if (!review) throw notFound('Resposta não encontrada.');
  if (review.quality !== null) throw conflict('Esta resposta já foi avaliada.');
  const card = await getOwnedCard(user.id, review.cardId);
  const cfg = dayConfig(user);

  // Salvaguarda: um cartão é reagendado no máximo uma vez por dia de estudo.
  const alreadyScheduledToday = card.lastReviewedAt !== null && card.lastReviewedAt >= studyDayStart(now, cfg).toJSDate();
  const reschedule = !review.isRedrill && !review.isPractice && !alreadyScheduledToday;

  if (!reschedule) {
    const rows = await db
      .update(reviews)
      .set({ quality, ratedAt: now, isRedrill: review.isPractice ? false : true })
      .where(and(eq(reviews.id, review.id), isNull(reviews.quality)))
      .returning({ id: reviews.id });
    if (rows.length === 0) throw conflict('Esta resposta já foi avaliada.');
    return {
      rescheduled: false,
      needsRedrill: !review.isPractice && needsRedrill(quality),
      repetitions: card.repetitions,
      easeFactor: card.easeFactor,
      intervalDays: card.intervalDays,
      nextDueAt: card.dueAt,
    };
  }

  const result = sm2({ repetitions: card.repetitions, easeFactor: card.easeFactor, intervalDays: card.intervalDays }, quality);
  const nextDueAt = dueDateFor(now, result.intervalDays, cfg);
  const daysLate = card.dueAt ? Math.max(0, studyDaysBetween(card.dueAt, now, cfg)) : null;

  await db.transaction(async (tx) => {
    const rows = await tx
      .update(reviews)
      .set({
        quality,
        ratedAt: now,
        prevRepetitions: card.repetitions,
        prevEaseFactor: card.easeFactor,
        prevIntervalDays: card.intervalDays,
        newRepetitions: result.repetitions,
        newEaseFactor: result.easeFactor,
        newIntervalDays: result.intervalDays,
        dueAtBefore: card.dueAt,
        nextDueAt,
        daysLate,
      })
      .where(and(eq(reviews.id, review.id), isNull(reviews.quality)))
      .returning({ id: reviews.id });
    if (rows.length === 0) throw conflict('Esta resposta já foi avaliada.');
    await tx
      .update(cards)
      .set({
        repetitions: result.repetitions,
        easeFactor: result.easeFactor,
        intervalDays: result.intervalDays,
        dueAt: nextDueAt,
        lastReviewedAt: now,
        reviewCount: card.reviewCount + 1,
        lapses: card.lapses + (!result.passed && card.repetitions > 0 ? 1 : 0),
      })
      .where(eq(cards.id, card.id));
    await tx.update(users).set({ lastActiveAt: now }).where(eq(users.id, user.id));
  });

  return {
    rescheduled: true,
    needsRedrill: needsRedrill(quality),
    passed: result.passed,
    repetitions: result.repetitions,
    easeFactor: result.easeFactor,
    intervalDays: result.intervalDays,
    nextDueAt,
  };
}

// ---------------------------------------------------------------------------
// Encerramento e resumo
// ---------------------------------------------------------------------------

export async function getSessionSummary(user: User, sessionId: string) {
  const session = await getOwnedSession(user.id, sessionId);
  const rows = await db
    .select({
      cardId: reviews.cardId,
      materialId: reviews.materialId,
      quality: reviews.quality,
      isCorrect: reviews.isCorrect,
      isRedrill: reviews.isRedrill,
      wasNew: reviews.wasNew,
      responseTimeMs: reviews.responseTimeMs,
      answeredAt: reviews.answeredAt,
      bloomLevel: reviews.bloomLevel,
    })
    .from(reviews)
    .where(eq(reviews.sessionId, sessionId))
    .orderBy(asc(reviews.answeredAt));

  const rated = rows.filter((r) => r.quality !== null);
  const first = rated.filter((r) => !r.isRedrill);
  const passed = first.filter((r) => (r.quality ?? 0) >= 3).length;
  const histogram = [0, 0, 0, 0, 0, 0];
  for (const r of first) histogram[r.quality!]!++;
  const times = rows.map((r) => r.responseTimeMs).filter((t): t is number => t !== null);
  const last = rows.at(-1)?.answeredAt ?? session.startedAt;
  const end = session.endedAt ?? last;

  const titles = await materialTitles(first.map((r) => r.materialId).filter((x): x is string => !!x));
  const byMaterial = new Map<string, { materialId: string; title: string; answered: number; passed: number }>();
  for (const r of first) {
    if (!r.materialId) continue;
    const m = byMaterial.get(r.materialId) ?? {
      materialId: r.materialId,
      title: titles.get(r.materialId) ?? '',
      answered: 0,
      passed: 0,
    };
    m.answered++;
    if ((r.quality ?? 0) >= 3) m.passed++;
    byMaterial.set(r.materialId, m);
  }

  return {
    session: {
      id: session.id,
      mode: session.mode,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      cardsPlanned: session.cardsPlanned,
    },
    answered: first.length,
    passed,
    accuracy: first.length ? passed / first.length : null,
    autoGraded: first.filter((r) => r.isCorrect !== null).length,
    autoCorrect: first.filter((r) => r.isCorrect === true).length,
    redrills: rated.filter((r) => r.isRedrill).length,
    newCards: first.filter((r) => r.wasNew).length,
    qualityHistogram: histogram,
    durationMs: Math.max(0, end.getTime() - session.startedAt.getTime()),
    avgResponseMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    byMaterial: [...byMaterial.values()],
  };
}

/**
 * Retomada de sessão (ex.: o estudante recarregou a página): devolve os
 * cartões planejados que ainda não receberam nota na primeira tentativa.
 */
export async function getSessionQueue(user: User, sessionId: string) {
  const session = await getOwnedSession(user.id, sessionId);
  const rated = await db
    .select({ cardId: reviews.cardId, quality: reviews.quality })
    .from(reviews)
    .where(and(eq(reviews.sessionId, sessionId), eq(reviews.isRedrill, false), isNotNull(reviews.quality)));
  const done = new Set(rated.map((r) => r.cardId));
  const remainingIds = session.cardIds.filter((id) => !done.has(id));
  let remaining: Card[] = [];
  if (remainingIds.length > 0 && !session.endedAt) {
    const rows = await db
      .select()
      .from(cards)
      .where(and(eq(cards.userId, user.id), inArray(cards.id, remainingIds), eq(cards.status, 'active')));
    const byId = new Map(rows.map((c) => [c.id, c]));
    remaining = remainingIds.map((id) => byId.get(id)).filter((c): c is Card => Boolean(c));
  }
  const titles = await materialTitles(remaining.map((c) => c.materialId));
  return {
    session: {
      id: session.id,
      mode: session.mode,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      cardsPlanned: session.cardsPlanned,
    },
    answered: done.size,
    passed: rated.filter((r) => (r.quality ?? 0) >= 3).length,
    cards: remaining.map((c) => toStudyCardDto(c, titles.get(c.materialId) ?? '')),
  };
}

export async function finishSession(user: User, sessionId: string, now = new Date()) {
  const session = await getOwnedSession(user.id, sessionId);
  if (!session.endedAt) {
    await db.update(studySessions).set({ endedAt: now }).where(eq(studySessions.id, sessionId));
  }
  return getSessionSummary(user, sessionId);
}

export async function listRecentSessions(user: User, limit = 20) {
  const sessions = await db
    .select()
    .from(studySessions)
    .where(eq(studySessions.userId, user.id))
    .orderBy(desc(studySessions.startedAt))
    .limit(limit);
  if (sessions.length === 0) return [];
  const stats = await db
    .select({
      sessionId: reviews.sessionId,
      answered: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.quality} is not null)::int`,
      passed: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.quality} >= 3)::int`,
      lastAt: sql<string>`max(${reviews.answeredAt})`,
    })
    .from(reviews)
    .where(
      inArray(
        reviews.sessionId,
        sessions.map((s) => s.id),
      ),
    )
    .groupBy(reviews.sessionId);
  const byId = new Map(stats.map((s) => [s.sessionId, s]));
  return sessions.map((s) => {
    const st = byId.get(s.id);
    return {
      id: s.id,
      mode: s.mode,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      cardsPlanned: s.cardsPlanned,
      answered: st?.answered ?? 0,
      passed: st?.passed ?? 0,
      lastActivityAt: st?.lastAt ? new Date(st.lastAt) : null,
    };
  });
}
