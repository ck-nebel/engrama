import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { cards, materials, reviews, type BloomLevel, type Card, type CardStatus, type QuestionType } from '../../db/schema.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { normalizeForMatch } from '../../lib/text.js';
import { TRUE_FALSE_OPTIONS } from '../generation/validate.js';
import { SM2_INITIAL_EASE } from '../srs/sm2.js';
import { toCardDto } from './card.dto.js';

export interface CardFilters {
  materialId?: string;
  status?: CardStatus;
  type?: QuestionType;
  bloomLevel?: BloomLevel;
  flagged?: boolean;
  state?: 'new' | 'review' | 'due';
  q?: string;
  sort?: 'created' | 'due' | 'difficulty' | 'topic';
  limit: number;
  offset: number;
}

export async function listCards(userId: string, f: CardFilters) {
  const conds: SQL[] = [eq(cards.userId, userId)];
  if (f.materialId) conds.push(eq(cards.materialId, f.materialId));
  if (f.status) conds.push(eq(cards.status, f.status));
  if (f.type) conds.push(eq(cards.type, f.type));
  if (f.bloomLevel) conds.push(eq(cards.bloomLevel, f.bloomLevel));
  if (f.flagged !== undefined) conds.push(eq(cards.flagged, f.flagged));
  if (f.state === 'new') conds.push(isNull(cards.lastReviewedAt));
  if (f.state === 'review') conds.push(isNotNull(cards.lastReviewedAt));
  if (f.state === 'due') conds.push(sql`${cards.dueAt} <= now()`);
  if (f.q?.trim()) {
    const like = `%${f.q.trim().replace(/[%_]/g, '\\$&')}%`;
    conds.push(or(ilike(cards.question, like), ilike(cards.topic, like), ilike(cards.answer, like))!);
  }
  const where = and(...conds);
  const order =
    f.sort === 'due'
      ? [sql`${cards.dueAt} asc nulls last`, asc(cards.createdAt)]
      : f.sort === 'difficulty'
        ? [desc(cards.difficulty), asc(cards.createdAt)]
        : f.sort === 'topic'
          ? [asc(cards.topic), asc(cards.createdAt)]
          : [desc(cards.createdAt), asc(cards.question)];

  const [rows, [countRow]] = await Promise.all([
    db
      .select()
      .from(cards)
      .where(where)
      .orderBy(...order)
      .limit(f.limit)
      .offset(f.offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(cards)
      .where(where),
  ]);
  const now = new Date();
  return { items: rows.map((c) => toCardDto(c, now)), total: countRow?.total ?? 0 };
}

export async function getOwnedCard(userId: string, id: string): Promise<Card> {
  const [c] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.id, id), eq(cards.userId, userId)))
    .limit(1);
  if (!c) throw notFound('Pergunta não encontrada.');
  return c;
}

export async function getCardDetail(userId: string, id: string) {
  const card = await getOwnedCard(userId, id);
  const history = await db
    .select({
      id: reviews.id,
      answeredAt: reviews.answeredAt,
      quality: reviews.quality,
      isCorrect: reviews.isCorrect,
      isRedrill: reviews.isRedrill,
      isPractice: reviews.isPractice,
      responseTimeMs: reviews.responseTimeMs,
      newIntervalDays: reviews.newIntervalDays,
      newEaseFactor: reviews.newEaseFactor,
      userAnswer: reviews.userAnswer,
      selectedOption: reviews.selectedOption,
    })
    .from(reviews)
    .where(eq(reviews.cardId, id))
    .orderBy(desc(reviews.answeredAt))
    .limit(50);
  return { card: toCardDto(card), history };
}

export interface CardContentInput {
  type: QuestionType;
  question: string;
  options?: string[] | null;
  correctOption?: number | null;
  answer?: string | null;
  keyPoints?: string[] | null;
}

/** Valida e normaliza o conteúdo de um cartão conforme o tipo. */
export function normalizeCardContent(input: CardContentInput) {
  const question = input.question.trim();
  if (question.length < 5) throw badRequest('O enunciado é curto demais.');

  if (input.type === 'multiple_choice') {
    const options = (input.options ?? []).map((o) => o.trim());
    if (options.length < 3 || options.length > 5 || options.some((o) => !o)) {
      throw badRequest('A múltipla escolha deve ter de 3 a 5 alternativas preenchidas.');
    }
    if (new Set(options.map(normalizeForMatch)).size !== options.length) throw badRequest('Há alternativas repetidas.');
    const idx = input.correctOption ?? -1;
    if (!Number.isInteger(idx) || idx < 0 || idx >= options.length) throw badRequest('Indique a alternativa correta.');
    return { question, options, correctOption: idx, answer: options[idx]!, keyPoints: [] as string[] };
  }

  if (input.type === 'true_false') {
    let idx = input.correctOption;
    if (idx === undefined || idx === null) {
      const a = normalizeForMatch(input.answer ?? '');
      idx = /^(true|verdadeir)/.test(a) ? 0 : /^(false|fals)/.test(a) ? 1 : -1;
    }
    if (idx !== 0 && idx !== 1) throw badRequest('Indique se a afirmação é verdadeira ou falsa.');
    return {
      question,
      options: [...TRUE_FALSE_OPTIONS],
      correctOption: idx,
      answer: TRUE_FALSE_OPTIONS[idx],
      keyPoints: [] as string[],
    };
  }

  const answer = (input.answer ?? '').trim();
  if (answer.length < 1) throw badRequest('Informe a resposta esperada.');
  const keyPoints = (input.keyPoints ?? [])
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 5);
  return { question, options: null, correctOption: null, answer, keyPoints: keyPoints.length ? keyPoints : [answer] };
}

export interface ManualCardInput extends CardContentInput {
  materialId: string;
  explanation?: string | null;
  topic?: string | null;
  bloomLevel?: BloomLevel;
  difficulty?: number;
}

export async function createManualCard(userId: string, input: ManualCardInput) {
  const [m] = await db
    .select({ id: materials.id })
    .from(materials)
    .where(and(eq(materials.id, input.materialId), eq(materials.userId, userId)))
    .limit(1);
  if (!m) throw notFound('Material não encontrado.');
  const content = normalizeCardContent(input);
  const [card] = await db
    .insert(cards)
    .values({
      userId,
      materialId: input.materialId,
      origin: 'user',
      type: input.type,
      bloomLevel: input.bloomLevel ?? 'remember',
      difficulty: input.difficulty ?? 3,
      topic: input.topic?.trim() || 'Geral',
      explanation: input.explanation?.trim() ?? '',
      ...content,
    })
    .returning();
  return toCardDto(card!);
}

export interface CardUpdateInput {
  question?: string;
  options?: string[] | null;
  correctOption?: number | null;
  answer?: string | null;
  keyPoints?: string[] | null;
  explanation?: string | null;
  topic?: string | null;
  bloomLevel?: BloomLevel;
  difficulty?: number;
  status?: CardStatus;
}

export async function updateCard(userId: string, id: string, input: CardUpdateInput) {
  const card = await getOwnedCard(userId, id);
  const patch: Partial<typeof cards.$inferInsert> = {};
  const touchesContent = ['question', 'options', 'correctOption', 'answer', 'keyPoints'].some(
    (k) => (input as Record<string, unknown>)[k] !== undefined,
  );
  if (touchesContent) {
    Object.assign(
      patch,
      normalizeCardContent({
        type: card.type,
        question: input.question ?? card.question,
        options: input.options !== undefined ? input.options : card.options,
        correctOption: input.correctOption !== undefined ? input.correctOption : card.correctOption,
        answer: input.answer !== undefined ? input.answer : card.answer,
        keyPoints: input.keyPoints !== undefined ? input.keyPoints : card.keyPoints,
      }),
    );
  }
  if (input.explanation !== undefined) patch.explanation = input.explanation?.trim() ?? '';
  if (input.topic !== undefined) patch.topic = input.topic?.trim() || 'Geral';
  if (input.bloomLevel !== undefined) patch.bloomLevel = input.bloomLevel;
  if (input.difficulty !== undefined) patch.difficulty = input.difficulty;
  if (input.status !== undefined) patch.status = input.status;
  if (Object.keys(patch).length === 0) return toCardDto(card);
  const [updated] = await db.update(cards).set(patch).where(eq(cards.id, id)).returning();
  return toCardDto(updated!);
}

export async function flagCard(userId: string, id: string, reason: string | null, suspend: boolean) {
  await getOwnedCard(userId, id);
  const [updated] = await db
    .update(cards)
    .set({
      flagged: true,
      flagReason: reason?.trim() || 'Sinalizada pelo estudante',
      ...(suspend ? { status: 'suspended' as const } : {}),
    })
    .where(eq(cards.id, id))
    .returning();
  return toCardDto(updated!);
}

export async function unflagCard(userId: string, id: string) {
  await getOwnedCard(userId, id);
  const [updated] = await db.update(cards).set({ flagged: false, flagReason: null }).where(eq(cards.id, id)).returning();
  return toCardDto(updated!);
}

/** Reinicia o progresso do SM-2 (o cartão volta a ser "novo"). O histórico é mantido. */
export async function resetCard(userId: string, id: string) {
  await getOwnedCard(userId, id);
  const [updated] = await db
    .update(cards)
    .set({ repetitions: 0, easeFactor: SM2_INITIAL_EASE, intervalDays: 0, dueAt: null, lastReviewedAt: null, lapses: 0 })
    .where(eq(cards.id, id))
    .returning();
  return toCardDto(updated!);
}

export async function deleteCard(userId: string, id: string) {
  await getOwnedCard(userId, id);
  await db.delete(cards).where(eq(cards.id, id));
}

export async function bulkAction(userId: string, ids: string[], action: 'suspend' | 'activate' | 'delete') {
  if (ids.length === 0) return 0;
  const where = and(eq(cards.userId, userId), inArray(cards.id, ids));
  if (action === 'delete') {
    const rows = await db.delete(cards).where(where).returning({ id: cards.id });
    return rows.length;
  }
  const rows = await db
    .update(cards)
    .set({ status: action === 'suspend' ? 'suspended' : 'active' })
    .where(where)
    .returning({ id: cards.id });
  return rows.length;
}
