/**
 * Testes de retenção (pré e pós) para a validação experimental.
 *
 * Desenho previsto no projeto: pré-teste e pós-teste de retenção sobre o
 * material escolhido pelo participante, com um grupo de controle que estuda o
 * mesmo material com seus métodos habituais. Cuidados metodológicos
 * implementados:
 *  - os itens do teste são gerados separadamente das perguntas de estudo e
 *    instruídos a ter formulação diferente, para não testar o grupo
 *    experimental exatamente nas perguntas que ele praticou;
 *  - o gabarito NÃO é revelado ao participante após o teste (revelar seria,
 *    em si, uma intervenção de aprendizagem — o próprio efeito de teste);
 *  - o texto-fonte é copiado para o teste, que fica imune a edições
 *    posteriores do material.
 */
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  cards,
  materials,
  retentionTestAnswers,
  retentionTestAssignments,
  retentionTestAttempts,
  retentionTestItems,
  retentionTests,
  users,
  type AssignmentPhase,
  type BloomLevel,
  type QuestionType,
  type TestPhase,
  type User,
} from '../../db/schema.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { defaultRng } from '../../lib/random.js';
import { countWords } from '../../lib/text.js';
import { normalizeCardContent } from '../cards/cards.service.js';
import { allocateAcrossChunks, batches, chunkText } from '../generation/chunking.js';
import { generateQuestionsForChunk } from '../generation/generator.js';
import { gradeShortAnswer } from '../grading/grading.service.js';
import { getLlmClient } from '../llm/index.js';

export interface CreateTestInput {
  title: string;
  description?: string | null;
  sourceText?: string;
  materialId?: string;
  count?: number;
  types?: QuestionType[];
  bloomLevels?: BloomLevel[];
}

const activeGenerations = new Map<string, Promise<void>>();

export async function createRetentionTest(researcher: User, input: CreateTestInput) {
  let sourceText = input.sourceText?.trim() ?? '';
  let avoid: string[] = [];
  if (input.materialId) {
    const [m] = await db.select().from(materials).where(eq(materials.id, input.materialId)).limit(1);
    if (!m) throw notFound('Material não encontrado.');
    sourceText = m.content;
    const existing = await db.select({ q: cards.question }).from(cards).where(eq(cards.materialId, m.id));
    avoid = existing.map((e) => e.q);
  }
  if (countWords(sourceText) < 50) throw badRequest('O texto-base do teste precisa ter pelo menos 50 palavras.');

  const [test] = await db
    .insert(retentionTests)
    .values({
      title: input.title.trim(),
      description: input.description?.trim() || null,
      sourceText,
      createdById: researcher.id,
      generationStatus: 'queued',
    })
    .returning();

  const count = Math.min(40, Math.max(4, input.count ?? 12));
  const promise = generateTestItems(test!.id, {
    count,
    types: input.types?.length ? input.types : ['multiple_choice', 'short_answer'],
    bloomLevels: input.bloomLevels?.length ? input.bloomLevels : ['remember', 'understand', 'apply', 'analyze'],
    avoid,
  })
    .catch((err) => logger.error({ err, testId: test!.id }, 'Falha inesperada ao gerar teste de retenção'))
    .finally(() => activeGenerations.delete(test!.id));
  activeGenerations.set(test!.id, promise);
  return test!;
}

export async function awaitTestGeneration(testId: string) {
  await activeGenerations.get(testId);
}

async function generateTestItems(
  testId: string,
  opts: { count: number; types: QuestionType[]; bloomLevels: BloomLevel[]; avoid: string[] },
) {
  const [test] = await db.select().from(retentionTests).where(eq(retentionTests.id, testId)).limit(1);
  if (!test) return;
  await db.update(retentionTests).set({ generationStatus: 'running' }).where(eq(retentionTests.id, testId));

  const client = getLlmClient();
  const chunks = chunkText(test.sourceText);
  const allocation = allocateAcrossChunks(opts.count, chunks);
  const avoid = [...opts.avoid];
  let position = 0;
  let lastError: unknown = null;

  for (let ci = 0; ci < chunks.length; ci++) {
    for (const size of batches(allocation[ci]!)) {
      try {
        const out = await generateQuestionsForChunk(
          {
            title: test.title,
            chunk: chunks[ci]!,
            totalChunks: chunks.length,
            count: size,
            bloomLevels: opts.bloomLevels,
            types: opts.types,
            difficulty: 'standard',
            avoidQuestions: avoid,
            purpose: 'assessment',
            rotate: ci,
          },
          client,
          defaultRng,
        );
        const accepted = out.accepted.slice(0, size);
        if (accepted.length) {
          await db.insert(retentionTestItems).values(
            accepted.map((q) => ({
              testId,
              position: position++,
              type: q.type,
              bloomLevel: q.bloomLevel,
              difficulty: q.difficulty,
              topic: q.topic,
              question: q.question,
              options: q.options,
              correctOption: q.correctOption,
              answer: q.answer,
              keyPoints: q.keyPoints,
              explanation: q.explanation,
              sourceExcerpt: q.sourceExcerpt,
            })),
          );
          avoid.push(...accepted.map((q) => q.question));
        }
      } catch (err) {
        lastError = err;
        logger.warn({ err, testId }, 'Falha ao gerar itens do teste');
      }
    }
  }

  await db
    .update(retentionTests)
    .set({
      generationStatus: position > 0 ? 'succeeded' : 'failed',
      generationError: position > 0 ? null : lastError instanceof Error ? lastError.message : 'Nenhum item válido foi gerado.',
    })
    .where(eq(retentionTests.id, testId));
}

export async function failInterruptedTestGenerations(): Promise<number> {
  const rows = await db
    .update(retentionTests)
    .set({ generationStatus: 'failed', generationError: 'Geração interrompida pela reinicialização do servidor.' })
    .where(inArray(retentionTests.generationStatus, ['queued', 'running']))
    .returning({ id: retentionTests.id });
  return rows.length;
}

// ---------------------------------------------------------------------------
// Gestão (pesquisador)
// ---------------------------------------------------------------------------

export async function listTests() {
  const tests = await db.select().from(retentionTests).orderBy(asc(retentionTests.createdAt));
  const [items, assignments] = await Promise.all([
    db.select({ testId: retentionTestItems.testId }).from(retentionTestItems),
    db.select({ testId: retentionTestAssignments.testId }).from(retentionTestAssignments),
  ]);
  const count = (list: { testId: string }[], id: string) => list.filter((x) => x.testId === id).length;
  return tests.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    generationStatus: t.generationStatus,
    generationError: t.generationError,
    createdAt: t.createdAt,
    wordCount: countWords(t.sourceText),
    items: count(items, t.id),
    assignments: count(assignments, t.id),
  }));
}

export async function getTestDetail(testId: string) {
  const [test] = await db.select().from(retentionTests).where(eq(retentionTests.id, testId)).limit(1);
  if (!test) throw notFound('Teste não encontrado.');
  const [items, assignments, attempts] = await Promise.all([
    db.select().from(retentionTestItems).where(eq(retentionTestItems.testId, testId)).orderBy(asc(retentionTestItems.position)),
    db
      .select({
        id: retentionTestAssignments.id,
        userId: retentionTestAssignments.userId,
        openPhase: retentionTestAssignments.openPhase,
        createdAt: retentionTestAssignments.createdAt,
        participantCode: users.participantCode,
        name: users.name,
        studyGroup: users.studyGroup,
      })
      .from(retentionTestAssignments)
      .innerJoin(users, eq(users.id, retentionTestAssignments.userId))
      .where(eq(retentionTestAssignments.testId, testId)),
    db.select().from(retentionTestAttempts).where(eq(retentionTestAttempts.testId, testId)),
  ]);
  return {
    test,
    items,
    assignments: assignments.map((a) => ({
      ...a,
      attempts: attempts
        .filter((t) => t.assignmentId === a.id)
        .map((t) => ({ id: t.id, phase: t.phase, startedAt: t.startedAt, submittedAt: t.submittedAt, score: t.score })),
    })),
  };
}

export async function updateTest(testId: string, input: { title?: string; description?: string | null }) {
  const [t] = await db
    .update(retentionTests)
    .set({
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
    })
    .where(eq(retentionTests.id, testId))
    .returning();
  if (!t) throw notFound('Teste não encontrado.');
  return t;
}

export async function deleteTest(testId: string) {
  await db.delete(retentionTests).where(eq(retentionTests.id, testId));
}

export interface TestItemInput {
  type: QuestionType;
  question: string;
  options?: string[] | null;
  correctOption?: number | null;
  answer?: string | null;
  keyPoints?: string[] | null;
  bloomLevel?: BloomLevel;
  topic?: string | null;
}

async function ensureNoAttempts(testId: string) {
  const [a] = await db
    .select({ id: retentionTestAttempts.id })
    .from(retentionTestAttempts)
    .where(eq(retentionTestAttempts.testId, testId))
    .limit(1);
  if (a) throw conflict('Este teste já foi respondido por participantes; os itens não podem mais ser alterados.');
}

export async function addTestItem(testId: string, input: TestItemInput) {
  await ensureNoAttempts(testId);
  const content = normalizeCardContent(input);
  const existing = await db
    .select({ p: retentionTestItems.position })
    .from(retentionTestItems)
    .where(eq(retentionTestItems.testId, testId));
  const [item] = await db
    .insert(retentionTestItems)
    .values({
      testId,
      position: existing.reduce((m, e) => Math.max(m, e.p + 1), 0),
      type: input.type,
      bloomLevel: input.bloomLevel ?? 'remember',
      topic: input.topic?.trim() || 'Geral',
      ...content,
    })
    .returning();
  return item!;
}

export async function updateTestItem(testId: string, itemId: string, input: Partial<TestItemInput>) {
  await ensureNoAttempts(testId);
  const [item] = await db
    .select()
    .from(retentionTestItems)
    .where(and(eq(retentionTestItems.id, itemId), eq(retentionTestItems.testId, testId)))
    .limit(1);
  if (!item) throw notFound('Item não encontrado.');
  const content = normalizeCardContent({
    type: item.type,
    question: input.question ?? item.question,
    options: input.options !== undefined ? input.options : item.options,
    correctOption: input.correctOption !== undefined ? input.correctOption : item.correctOption,
    answer: input.answer !== undefined ? input.answer : item.answer,
    keyPoints: input.keyPoints !== undefined ? input.keyPoints : item.keyPoints,
  });
  const [updated] = await db
    .update(retentionTestItems)
    .set({
      ...content,
      ...(input.bloomLevel ? { bloomLevel: input.bloomLevel } : {}),
      ...(input.topic !== undefined ? { topic: input.topic?.trim() || 'Geral' } : {}),
    })
    .where(eq(retentionTestItems.id, itemId))
    .returning();
  return updated!;
}

export async function deleteTestItem(testId: string, itemId: string) {
  await ensureNoAttempts(testId);
  await db.delete(retentionTestItems).where(and(eq(retentionTestItems.id, itemId), eq(retentionTestItems.testId, testId)));
}

export async function assignTest(testId: string, userIds: string[]) {
  const [test] = await db.select({ id: retentionTests.id }).from(retentionTests).where(eq(retentionTests.id, testId)).limit(1);
  if (!test) throw notFound('Teste não encontrado.');
  const found = await db.select({ id: users.id }).from(users).where(inArray(users.id, userIds));
  if (found.length !== new Set(userIds).size) throw notFound('Participante não encontrado.');
  await db
    .insert(retentionTestAssignments)
    .values(userIds.map((userId) => ({ testId, userId })))
    .onConflictDoNothing();
  return getTestDetail(testId);
}

export async function setAssignmentPhase(assignmentId: string, openPhase: AssignmentPhase) {
  const [a] = await db
    .update(retentionTestAssignments)
    .set({ openPhase })
    .where(eq(retentionTestAssignments.id, assignmentId))
    .returning();
  if (!a) throw notFound('Atribuição não encontrada.');
  return a;
}

export async function deleteAssignment(assignmentId: string) {
  await db.delete(retentionTestAssignments).where(eq(retentionTestAssignments.id, assignmentId));
}

/** Correção manual de uma resposta (ex.: resposta aberta mal avaliada pela correção automática). */
export async function overrideAnswer(researcher: User, answerId: string, score: number) {
  const [ans] = await db.select().from(retentionTestAnswers).where(eq(retentionTestAnswers.id, answerId)).limit(1);
  if (!ans) throw notFound('Resposta não encontrada.');
  const s = Math.min(1, Math.max(0, score));
  await db
    .update(retentionTestAnswers)
    .set({ score: s, isCorrect: s >= 0.75, overriddenById: researcher.id })
    .where(eq(retentionTestAnswers.id, answerId));
  await recomputeAttemptScore(ans.attemptId);
  return { ok: true };
}

async function recomputeAttemptScore(attemptId: string) {
  const answers = await db
    .select({ score: retentionTestAnswers.score })
    .from(retentionTestAnswers)
    .where(eq(retentionTestAnswers.attemptId, attemptId));
  const [attempt] = await db.select().from(retentionTestAttempts).where(eq(retentionTestAttempts.id, attemptId)).limit(1);
  if (!attempt) return;
  const total = attempt.total || answers.length;
  const score = total > 0 ? answers.reduce((s, a) => s + a.score, 0) / total : 0;
  await db.update(retentionTestAttempts).set({ score }).where(eq(retentionTestAttempts.id, attemptId));
}

export async function getAttemptDetail(attemptId: string) {
  const [attempt] = await db.select().from(retentionTestAttempts).where(eq(retentionTestAttempts.id, attemptId)).limit(1);
  if (!attempt) throw notFound('Tentativa não encontrada.');
  const answers = await db
    .select({
      id: retentionTestAnswers.id,
      itemId: retentionTestAnswers.itemId,
      selectedOption: retentionTestAnswers.selectedOption,
      userAnswer: retentionTestAnswers.userAnswer,
      isCorrect: retentionTestAnswers.isCorrect,
      score: retentionTestAnswers.score,
      gradingMethod: retentionTestAnswers.gradingMethod,
      feedback: retentionTestAnswers.feedback,
      overridden: retentionTestAnswers.overriddenById,
      question: retentionTestItems.question,
      type: retentionTestItems.type,
      options: retentionTestItems.options,
      correctOption: retentionTestItems.correctOption,
      expectedAnswer: retentionTestItems.answer,
      position: retentionTestItems.position,
    })
    .from(retentionTestAnswers)
    .innerJoin(retentionTestItems, eq(retentionTestItems.id, retentionTestAnswers.itemId))
    .where(eq(retentionTestAnswers.attemptId, attemptId))
    .orderBy(asc(retentionTestItems.position));
  return { attempt, answers };
}

// ---------------------------------------------------------------------------
// Participante
// ---------------------------------------------------------------------------

export async function listMyTests(user: User) {
  const rows = await db
    .select({
      assignmentId: retentionTestAssignments.id,
      openPhase: retentionTestAssignments.openPhase,
      testId: retentionTests.id,
      title: retentionTests.title,
      description: retentionTests.description,
    })
    .from(retentionTestAssignments)
    .innerJoin(retentionTests, eq(retentionTests.id, retentionTestAssignments.testId))
    .where(eq(retentionTestAssignments.userId, user.id));
  if (rows.length === 0) return [];
  const attempts = await db
    .select()
    .from(retentionTestAttempts)
    .where(
      inArray(
        retentionTestAttempts.assignmentId,
        rows.map((r) => r.assignmentId),
      ),
    );
  return rows.map((r) => {
    const mine = attempts.filter((a) => a.assignmentId === r.assignmentId);
    const done = (p: TestPhase) => mine.some((a) => a.phase === p && a.submittedAt);
    const phase = r.openPhase === 'closed' ? null : r.openPhase;
    return {
      ...r,
      completed: { pre: done('pre'), post: done('post') },
      available: phase !== null && !done(phase),
      phase,
    };
  });
}

export async function startMyTest(user: User, assignmentId: string) {
  const [a] = await db
    .select()
    .from(retentionTestAssignments)
    .where(and(eq(retentionTestAssignments.id, assignmentId), eq(retentionTestAssignments.userId, user.id)))
    .limit(1);
  if (!a) throw notFound('Teste não encontrado.');
  if (a.openPhase === 'closed') throw forbidden('Este teste não está aberto no momento.');
  const phase = a.openPhase as TestPhase;

  const items = await db
    .select()
    .from(retentionTestItems)
    .where(eq(retentionTestItems.testId, a.testId))
    .orderBy(asc(retentionTestItems.position));
  if (items.length === 0) throw badRequest('Este teste ainda não tem itens.');

  let [attempt] = await db
    .select()
    .from(retentionTestAttempts)
    .where(and(eq(retentionTestAttempts.assignmentId, a.id), eq(retentionTestAttempts.phase, phase)))
    .limit(1);
  if (attempt?.submittedAt) throw conflict('Você já respondeu este teste nesta etapa.');
  if (!attempt) {
    [attempt] = await db
      .insert(retentionTestAttempts)
      .values({ assignmentId: a.id, testId: a.testId, userId: user.id, phase, total: items.length })
      .returning();
  }
  const [test] = await db.select({ title: retentionTests.title }).from(retentionTests).where(eq(retentionTests.id, a.testId));
  return {
    attempt: { id: attempt!.id, phase, startedAt: attempt!.startedAt },
    title: test?.title ?? '',
    items: items.map((i) => ({ id: i.id, type: i.type, question: i.question, options: i.options })),
  };
}

export interface TestAnswerInput {
  itemId: string;
  selectedOption?: number | null;
  userAnswer?: string | null;
}

export async function submitMyTest(user: User, attemptId: string, answers: TestAnswerInput[]) {
  const [attempt] = await db
    .select()
    .from(retentionTestAttempts)
    .where(and(eq(retentionTestAttempts.id, attemptId), eq(retentionTestAttempts.userId, user.id)))
    .limit(1);
  if (!attempt) throw notFound('Tentativa não encontrada.');
  if (attempt.submittedAt) throw conflict('Este teste já foi enviado.');

  const items = await db.select().from(retentionTestItems).where(eq(retentionTestItems.testId, attempt.testId));
  const byItem = new Map(answers.map((a) => [a.itemId, a]));

  const graded = await Promise.all(
    items.map(async (item) => {
      const a = byItem.get(item.id);
      if (item.type === 'short_answer') {
        const text = a?.userAnswer?.trim() ?? '';
        if (!text) return { item, a, isCorrect: false, score: 0, method: 'self' as const, feedback: null };
        const g = await gradeShortAnswer({
          question: item.question,
          expectedAnswer: item.answer,
          keyPoints: item.keyPoints,
          sourceExcerpt: item.sourceExcerpt,
          userAnswer: text,
        });
        return { item, a, isCorrect: g.verdict === 'correct', score: g.score, method: g.method, feedback: g.feedback };
      }
      const correct = a?.selectedOption !== undefined && a?.selectedOption !== null && a.selectedOption === item.correctOption;
      return { item, a, isCorrect: correct, score: correct ? 1 : 0, method: 'exact' as const, feedback: null };
    }),
  );

  const score = graded.length ? graded.reduce((s, g) => s + g.score, 0) / graded.length : 0;
  await db.transaction(async (tx) => {
    await tx.insert(retentionTestAnswers).values(
      graded.map((g) => ({
        attemptId,
        itemId: g.item.id,
        selectedOption: g.a?.selectedOption ?? null,
        userAnswer: g.a?.userAnswer?.trim() || null,
        isCorrect: g.isCorrect,
        score: g.score,
        gradingMethod: g.method,
        feedback: g.feedback,
      })),
    );
    await tx
      .update(retentionTestAttempts)
      .set({ submittedAt: new Date(), score, total: graded.length })
      .where(eq(retentionTestAttempts.id, attemptId));
  });
  // O gabarito não é revelado ao participante (ver comentário no topo do arquivo).
  return {
    submitted: true,
    answered: answers.filter((a) => a.selectedOption != null || a.userAnswer?.trim()).length,
    total: graded.length,
  };
}
