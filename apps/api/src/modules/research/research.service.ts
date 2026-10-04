/**
 * Painel do pesquisador: participantes, grupos, indicadores agregados,
 * avaliação das perguntas por especialistas e exportação dos dados.
 *
 * As exportações usam o código do participante (pseudonimização), sem nome
 * nem e-mail, em conformidade com a LGPD e com a ética em pesquisa.
 */
import { and, asc, desc, eq, inArray, isNotNull, notInArray, sql } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import {
  cards,
  generationJobs,
  materials,
  questionEvaluations,
  retentionTestAnswers,
  retentionTestAttempts,
  retentionTestItems,
  retentionTests,
  reviews,
  studySessions,
  susResponses,
  users,
  type BloomLevel,
  type Role,
  type StudyGroup,
  type User,
} from '../../db/schema.js';
import { toCsv } from '../../lib/csv.js';
import { groupCountsByUser } from '../groups/groups.service.js';
import { columnsOf } from './export-columns.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';

// ---------------------------------------------------------------------------
// Participantes e visão geral
// ---------------------------------------------------------------------------

export async function listParticipants() {
  const [people, cardCounts, reviewAgg, materialCounts, sus, attempts, groupCounts] = await Promise.all([
    db.select().from(users).orderBy(asc(users.createdAt)),
    db
      .select({ userId: cards.userId, n: sql<number>`count(*)::int` })
      .from(cards)
      .groupBy(cards.userId),
    db
      .select({
        userId: reviews.userId,
        reviews: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.isPractice} = false and ${reviews.quality} is not null)::int`,
        passed: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.isPractice} = false and ${reviews.quality} >= 3)::int`,
        scheduled: sql<number>`count(*) filter (where ${reviews.daysLate} is not null)::int`,
        onTime: sql<number>`count(*) filter (where ${reviews.daysLate} = 0)::int`,
        studyDays: sql<number>`count(distinct date(${reviews.answeredAt}))::int`,
        lastReviewAt: sql<string | null>`max(${reviews.answeredAt})`,
      })
      .from(reviews)
      .groupBy(reviews.userId),
    db
      .select({ userId: materials.userId, n: sql<number>`count(*)::int` })
      .from(materials)
      .groupBy(materials.userId),
    db
      .select({ userId: susResponses.userId, score: susResponses.score, createdAt: susResponses.createdAt })
      .from(susResponses)
      .orderBy(desc(susResponses.createdAt)),
    db
      .select({ userId: retentionTestAttempts.userId, phase: retentionTestAttempts.phase, score: retentionTestAttempts.score })
      .from(retentionTestAttempts)
      .where(isNotNull(retentionTestAttempts.submittedAt)),
    groupCountsByUser(),
  ]);
  const cMap = new Map(cardCounts.map((c) => [c.userId, c.n]));
  const rMap = new Map(reviewAgg.map((r) => [r.userId, r]));
  const mMap = new Map(materialCounts.map((m) => [m.userId, m.n]));
  const susMap = new Map<string, number>();
  for (const s of sus) if (!susMap.has(s.userId)) susMap.set(s.userId, s.score);
  const avgScore = (userId: string, phase: 'pre' | 'post') => {
    const list = attempts.filter((a) => a.userId === userId && a.phase === phase && a.score !== null);
    return list.length ? list.reduce((s, a) => s + (a.score ?? 0), 0) / list.length : null;
  };

  return people.map((u) => {
    const r = rMap.get(u.id);
    return {
      id: u.id,
      participantCode: u.participantCode,
      name: u.name,
      email: u.email,
      role: u.role,
      studyGroup: u.studyGroup,
      courseModality: u.courseModality,
      createdAt: u.createdAt,
      lastActiveAt: u.lastActiveAt,
      consentAt: u.consentAt,
      materials: mMap.get(u.id) ?? 0,
      cards: cMap.get(u.id) ?? 0,
      reviews: r?.reviews ?? 0,
      accuracy: r && r.reviews > 0 ? r.passed / r.reviews : null,
      onTimeRate: r && r.scheduled > 0 ? r.onTime / r.scheduled : null,
      studyDays: r?.studyDays ?? 0,
      susScore: susMap.get(u.id) ?? null,
      preTestScore: avgScore(u.id, 'pre'),
      postTestScore: avgScore(u.id, 'post'),
      /** Grupos de estudo (recurso colaborativo) de que participa — não confundir com studyGroup. */
      groupMemberships: groupCounts.get(u.id) ?? 0,
    };
  });
}

export async function updateParticipant(actor: User, userId: string, input: { studyGroup?: StudyGroup | null; role?: Role }) {
  if (input.role && userId === actor.id && input.role !== 'researcher') {
    throw badRequest('Você não pode remover o seu próprio papel de pesquisador.');
  }
  const [u] = await db
    .update(users)
    .set({
      ...(input.studyGroup !== undefined ? { studyGroup: input.studyGroup } : {}),
      ...(input.role ? { role: input.role } : {}),
    })
    .where(eq(users.id, userId))
    .returning();
  if (!u) throw notFound('Participante não encontrado.');
  return u;
}

export async function researchOverview() {
  const participants = await listParticipants();
  const students = participants.filter((p) => p.role === 'student');
  const groups: (StudyGroup | 'sem_grupo')[] = ['experimental', 'control', 'sem_grupo'];
  const mean = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  return {
    totals: {
      participants: students.length,
      evaluators: participants.filter((p) => p.role === 'evaluator').length,
      researchers: participants.filter((p) => p.role === 'researcher').length,
    },
    byGroup: groups.map((g) => {
      const list = students.filter((p) => (p.studyGroup ?? 'sem_grupo') === g);
      return {
        group: g,
        participants: list.length,
        reviews: list.reduce((s, p) => s + p.reviews, 0),
        meanAccuracy: mean(list.map((p) => p.accuracy)),
        meanOnTimeRate: mean(list.map((p) => p.onTimeRate)),
        meanStudyDays: mean(list.map((p) => p.studyDays)),
        meanSus: mean(list.map((p) => p.susScore)),
        susResponses: list.filter((p) => p.susScore !== null).length,
        meanPreTest: mean(list.map((p) => p.preTestScore)),
        meanPostTest: mean(list.map((p) => p.postTestScore)),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Avaliação das perguntas por especialistas
// ---------------------------------------------------------------------------

export async function setEvaluationPool(actor: User, materialId: string, enabled: boolean) {
  const [m] = await db
    .update(materials)
    .set({ evaluationPool: enabled })
    .where(and(eq(materials.id, materialId), eq(materials.userId, actor.id)))
    .returning({ id: materials.id, evaluationPool: materials.evaluationPool });
  if (!m) throw notFound('Material não encontrado entre os seus materiais.');
  return m;
}

export async function evaluationProgress(evaluator: User) {
  const [pool] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(cards)
    .innerJoin(materials, eq(materials.id, cards.materialId))
    .where(and(eq(materials.evaluationPool, true), inArray(cards.origin, ['llm', 'demo'])));
  const [done] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(questionEvaluations)
    .where(eq(questionEvaluations.evaluatorId, evaluator.id));
  return { pool: pool?.n ?? 0, evaluated: done?.n ?? 0 };
}

export async function nextCardToEvaluate(evaluator: User) {
  const evaluated = db
    .select({ id: questionEvaluations.cardId })
    .from(questionEvaluations)
    .where(eq(questionEvaluations.evaluatorId, evaluator.id));
  const [row] = await db
    .select({ card: cards, materialTitle: materials.title, materialContent: materials.content })
    .from(cards)
    .innerJoin(materials, eq(materials.id, cards.materialId))
    .where(and(eq(materials.evaluationPool, true), inArray(cards.origin, ['llm', 'demo']), notInArray(cards.id, evaluated)))
    .orderBy(sql`random()`)
    .limit(1);
  const progress = await evaluationProgress(evaluator);
  if (!row) return { card: null, progress };
  const c = row.card;
  return {
    card: {
      id: c.id,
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
      materialTitle: row.materialTitle,
      materialContent: row.materialContent,
    },
    progress,
  };
}

export interface EvaluationInput {
  cardId: string;
  relevance: number;
  fidelity: number;
  clarity: number;
  difficultyAdequacy: number;
  bloomAgrees: boolean;
  suggestedBloom?: BloomLevel | null;
  comment?: string | null;
}

export async function submitEvaluation(evaluator: User, input: EvaluationInput) {
  const [c] = await db
    .select({ id: cards.id })
    .from(cards)
    .innerJoin(materials, eq(materials.id, cards.materialId))
    .where(and(eq(cards.id, input.cardId), eq(materials.evaluationPool, true)))
    .limit(1);
  if (!c) throw notFound('Pergunta não disponível para avaliação.');
  const rows = await db
    .insert(questionEvaluations)
    .values({
      cardId: input.cardId,
      evaluatorId: evaluator.id,
      relevance: input.relevance,
      fidelity: input.fidelity,
      clarity: input.clarity,
      difficultyAdequacy: input.difficultyAdequacy,
      bloomAgrees: input.bloomAgrees,
      suggestedBloom: input.bloomAgrees ? null : (input.suggestedBloom ?? null),
      comment: input.comment?.trim() || null,
    })
    .onConflictDoNothing()
    .returning({ id: questionEvaluations.id });
  if (rows.length === 0) throw conflict('Você já avaliou esta pergunta.');
  return { id: rows[0]!.id };
}

export async function evaluationSummary() {
  const rows = await db
    .select({
      cardId: questionEvaluations.cardId,
      evaluatorId: questionEvaluations.evaluatorId,
      relevance: questionEvaluations.relevance,
      fidelity: questionEvaluations.fidelity,
      clarity: questionEvaluations.clarity,
      difficultyAdequacy: questionEvaluations.difficultyAdequacy,
      bloomAgrees: questionEvaluations.bloomAgrees,
      bloomLevel: cards.bloomLevel,
      type: cards.type,
      fidelityScore: cards.fidelityScore,
    })
    .from(questionEvaluations)
    .innerJoin(cards, eq(cards.id, questionEvaluations.cardId));

  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const summarize = (list: typeof rows) => ({
    n: list.length,
    relevance: mean(list.map((r) => r.relevance)),
    fidelity: mean(list.map((r) => r.fidelity)),
    clarity: mean(list.map((r) => r.clarity)),
    difficultyAdequacy: mean(list.map((r) => r.difficultyAdequacy)),
    bloomAgreement: list.length ? list.filter((r) => r.bloomAgrees).length / list.length : null,
  });

  const groupBy = <K extends string>(key: (r: (typeof rows)[number]) => K) => {
    const m = new Map<K, typeof rows>();
    for (const r of rows) {
      const k = key(r);
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.entries()].map(([k, list]) => ({ key: k, ...summarize(list) }));
  };

  // Concordância entre avaliadores nas perguntas avaliadas por mais de um especialista.
  const byCard = new Map<string, typeof rows>();
  for (const r of rows) byCard.set(r.cardId, [...(byCard.get(r.cardId) ?? []), r]);
  const multi = [...byCard.values()].filter((l) => l.length >= 2);
  let pairs = 0;
  let bloomAgreePairs = 0;
  let absDiffSum = 0;
  for (const list of multi) {
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        pairs++;
        if (list[i]!.bloomAgrees === list[j]!.bloomAgrees) bloomAgreePairs++;
        absDiffSum +=
          (Math.abs(list[i]!.relevance - list[j]!.relevance) +
            Math.abs(list[i]!.fidelity - list[j]!.fidelity) +
            Math.abs(list[i]!.clarity - list[j]!.clarity) +
            Math.abs(list[i]!.difficultyAdequacy - list[j]!.difficultyAdequacy)) /
          4;
      }
  }

  return {
    overall: summarize(rows),
    evaluators: new Set(rows.map((r) => r.evaluatorId)).size,
    cardsEvaluated: byCard.size,
    byBloom: groupBy((r) => r.bloomLevel),
    byType: groupBy((r) => r.type),
    interRater: {
      cardsWithMultipleRatings: multi.length,
      pairs,
      bloomJudgementAgreement: pairs ? bloomAgreePairs / pairs : null,
      meanAbsoluteDifference: pairs ? absDiffSum / pairs : null,
    },
    automaticFidelity: {
      meanScore: mean(rows.map((r) => r.fidelityScore).filter((x): x is number => x !== null)),
    },
  };
}

// ---------------------------------------------------------------------------
// Exportação (CSV)
// ---------------------------------------------------------------------------

export const DATASETS = [
  'participantes',
  'revisoes',
  'sessoes',
  'cartoes',
  'sus',
  'avaliacoes',
  'testes',
  'testes_itens',
  'geracoes',
] as const;
export type Dataset = (typeof DATASETS)[number];

async function codeMap() {
  const rows = await db
    .select({ id: users.id, code: users.participantCode, group: users.studyGroup, role: users.role })
    .from(users);
  return new Map(rows.map((r) => [r.id, r]));
}

export async function exportDataset(dataset: Dataset): Promise<string> {
  const codes = await codeMap();
  const who = (id: string | null) => codes.get(id ?? '')?.code ?? '';
  const group = (id: string | null) => codes.get(id ?? '')?.group ?? '';
  // Cabeçalho explícito: sai mesmo quando não há linhas.
  const csv = <T extends Record<string, unknown>>(rows: T[]) => {
    const columns = columnsOf(dataset);
    // Proteção contra divergência entre o código e o dicionário de dados.
    if (!env.isProduction && rows[0] && Object.keys(rows[0]).join(',') !== columns.join(',')) {
      throw new Error(`Colunas de "${dataset}" divergem do dicionário de dados (export-columns.ts).`);
    }
    return toCsv(rows, columns as (keyof T & string)[]);
  };

  switch (dataset) {
    case 'participantes': {
      const list = await listParticipants();
      return csv(
        list.map((p) => ({
          participante: p.participantCode,
          papel: p.role,
          grupo: p.studyGroup ?? '',
          modalidade: p.courseModality ?? '',
          cadastrado_em: p.createdAt,
          consentimento_em: p.consentAt,
          ultimo_acesso: p.lastActiveAt,
          materiais: p.materials,
          cartoes: p.cards,
          revisoes: p.reviews,
          taxa_acerto: p.accuracy,
          pontualidade: p.onTimeRate,
          dias_com_estudo: p.studyDays,
          sus: p.susScore,
          teste_pre: p.preTestScore,
          teste_pos: p.postTestScore,
          grupos_estudo: p.groupMemberships,
        })),
      );
    }
    case 'revisoes': {
      const rows = await db.select().from(reviews).orderBy(asc(reviews.answeredAt));
      return csv(
        rows.map((r) => ({
          participante: who(r.userId),
          grupo: group(r.userId),
          revisao_id: r.id,
          cartao_id: r.cardId,
          sessao_id: r.sessionId,
          material_id: r.materialId,
          respondido_em: r.answeredAt,
          avaliado_em: r.ratedAt,
          tipo_questao: r.questionType,
          nivel_bloom: r.bloomLevel,
          dificuldade: r.difficulty,
          cartao_novo: r.wasNew,
          repeticao_mesmo_dia: r.isRedrill,
          pratica_livre: r.isPractice,
          desistiu: r.gaveUp,
          correta_auto: r.isCorrect,
          metodo_correcao: r.gradingMethod,
          pontuacao_correcao: r.gradingScore,
          tempo_resposta_ms: r.responseTimeMs,
          nota_sugerida: r.suggestedQuality,
          nota: r.quality,
          repeticoes_antes: r.prevRepetitions,
          ef_antes: r.prevEaseFactor,
          intervalo_antes: r.prevIntervalDays,
          repeticoes_depois: r.newRepetitions,
          ef_depois: r.newEaseFactor,
          intervalo_depois: r.newIntervalDays,
          vencimento_anterior: r.dueAtBefore,
          proximo_vencimento: r.nextDueAt,
          dias_atraso: r.daysLate,
          recordacao_prevista: r.predictedRecall,
        })),
      );
    }
    case 'sessoes': {
      const [sessions, stats] = await Promise.all([
        db.select().from(studySessions).orderBy(asc(studySessions.startedAt)),
        db
          .select({
            sessionId: reviews.sessionId,
            answered: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.quality} is not null)::int`,
            passed: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.quality} >= 3)::int`,
            redrills: sql<number>`count(*) filter (where ${reviews.isRedrill} = true)::int`,
            timeMs: sql<number>`coalesce(sum(${reviews.responseTimeMs}), 0)::bigint`,
          })
          .from(reviews)
          .groupBy(reviews.sessionId),
      ]);
      const sMap = new Map(stats.map((s) => [s.sessionId, s]));
      return csv(
        sessions.map((s) => ({
          participante: who(s.userId),
          grupo: group(s.userId),
          sessao_id: s.id,
          modo: s.mode,
          inicio: s.startedAt,
          fim: s.endedAt,
          cartoes_planejados: s.cardsPlanned,
          respondidas: sMap.get(s.id)?.answered ?? 0,
          acertos: sMap.get(s.id)?.passed ?? 0,
          repeticoes_mesmo_dia: sMap.get(s.id)?.redrills ?? 0,
          tempo_resposta_total_ms: Number(sMap.get(s.id)?.timeMs ?? 0),
        })),
      );
    }
    case 'cartoes': {
      const rows = await db.select().from(cards).orderBy(asc(cards.createdAt));
      return csv(
        rows.map((c) => ({
          participante: who(c.userId),
          grupo: group(c.userId),
          cartao_id: c.id,
          material_id: c.materialId,
          geracao_id: c.generationJobId,
          origem: c.origin,
          tipo: c.type,
          nivel_bloom: c.bloomLevel,
          dificuldade: c.difficulty,
          topico: c.topic,
          fidelidade_automatica: c.fidelityScore,
          status: c.status,
          sinalizada: c.flagged,
          motivo_sinalizacao: c.flagReason,
          repeticoes: c.repetitions,
          ef: c.easeFactor,
          intervalo_dias: c.intervalDays,
          revisoes: c.reviewCount,
          lapsos: c.lapses,
          criado_em: c.createdAt,
          pergunta: c.question,
          resposta: c.answer,
        })),
      );
    }
    case 'sus': {
      const rows = await db.select().from(susResponses).orderBy(asc(susResponses.createdAt));
      return csv(
        rows.map((s) => ({
          participante: who(s.userId),
          grupo: group(s.userId),
          respondido_em: s.createdAt,
          ...Object.fromEntries(s.answers.map((a, i) => [`q${i + 1}`, a])),
          pontuacao_sus: s.score,
          comentario: s.comment,
        })),
      );
    }
    case 'avaliacoes': {
      const rows = await db
        .select({ e: questionEvaluations, c: cards })
        .from(questionEvaluations)
        .innerJoin(cards, eq(cards.id, questionEvaluations.cardId))
        .orderBy(asc(questionEvaluations.createdAt));
      return csv(
        rows.map(({ e, c }) => ({
          avaliador: who(e.evaluatorId),
          cartao_id: e.cardId,
          tipo: c.type,
          nivel_bloom: c.bloomLevel,
          dificuldade: c.difficulty,
          fidelidade_automatica: c.fidelityScore,
          relevancia: e.relevance,
          fidelidade: e.fidelity,
          clareza: e.clarity,
          adequacao_dificuldade: e.difficultyAdequacy,
          concorda_bloom: e.bloomAgrees,
          bloom_sugerido: e.suggestedBloom,
          comentario: e.comment,
          avaliado_em: e.createdAt,
        })),
      );
    }
    case 'testes': {
      const rows = await db
        .select({ a: retentionTestAttempts, title: retentionTests.title })
        .from(retentionTestAttempts)
        .innerJoin(retentionTests, eq(retentionTests.id, retentionTestAttempts.testId))
        .orderBy(asc(retentionTestAttempts.startedAt));
      return csv(
        rows.map(({ a, title }) => ({
          participante: who(a.userId),
          grupo: group(a.userId),
          teste_id: a.testId,
          teste: title,
          fase: a.phase,
          iniciado_em: a.startedAt,
          enviado_em: a.submittedAt,
          itens: a.total,
          pontuacao: a.score,
        })),
      );
    }
    case 'testes_itens': {
      const rows = await db
        .select({ ans: retentionTestAnswers, att: retentionTestAttempts, item: retentionTestItems })
        .from(retentionTestAnswers)
        .innerJoin(retentionTestAttempts, eq(retentionTestAttempts.id, retentionTestAnswers.attemptId))
        .innerJoin(retentionTestItems, eq(retentionTestItems.id, retentionTestAnswers.itemId))
        .orderBy(asc(retentionTestAttempts.startedAt), asc(retentionTestItems.position));
      return csv(
        rows.map(({ ans, att, item }) => ({
          participante: who(att.userId),
          grupo: group(att.userId),
          teste_id: att.testId,
          fase: att.phase,
          item_id: item.id,
          posicao: item.position,
          tipo: item.type,
          nivel_bloom: item.bloomLevel,
          correta: ans.isCorrect,
          pontuacao: ans.score,
          metodo_correcao: ans.gradingMethod,
          corrigido_manualmente: ans.overriddenById !== null,
        })),
      );
    }
    case 'geracoes': {
      const rows = await db.select().from(generationJobs).orderBy(asc(generationJobs.createdAt));
      return csv(
        rows.map((j) => ({
          geracao_id: j.id,
          participante: who(j.userId),
          material_id: j.materialId,
          provedor: j.provider,
          modelo: j.model,
          versao_prompt: j.promptVersion,
          status: j.status,
          solicitadas: j.params.count,
          criadas: j.questionsCreated,
          rejeitadas: j.questionsRejected,
          motivos_rejeicao: j.rejectionReasons,
          niveis_bloom: j.params.bloomLevels.join('|'),
          tipos: j.params.types.join('|'),
          dificuldade: j.params.resolvedDifficulty ?? j.params.difficulty,
          tokens_entrada: j.inputTokens,
          tokens_saida: j.outputTokens,
          latencia_ms: j.latencyMs,
          criado_em: j.createdAt,
          concluido_em: j.finishedAt,
          erro: j.error,
        })),
      );
    }
  }
}

export async function researcherMaterials(actor: User) {
  return db
    .select({
      id: materials.id,
      title: materials.title,
      evaluationPool: materials.evaluationPool,
      wordCount: materials.wordCount,
    })
    .from(materials)
    .where(eq(materials.userId, actor.id))
    .orderBy(desc(materials.updatedAt));
}

/** Materiais de todos os participantes (para criar testes de retenção a partir deles). */
export async function allMaterialsForTests() {
  return db
    .select({
      id: materials.id,
      title: materials.title,
      wordCount: materials.wordCount,
      participantCode: users.participantCode,
      studyGroup: users.studyGroup,
    })
    .from(materials)
    .innerJoin(users, eq(users.id, materials.userId))
    .orderBy(desc(materials.createdAt));
}
