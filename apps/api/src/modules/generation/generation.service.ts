/**
 * Orquestração da geração de perguntas: cria um "job" assíncrono, divide o
 * material em blocos, chama o gerador (LLM ou heurístico) bloco a bloco,
 * valida, deduplica e grava as perguntas como cartões novos do SM-2.
 *
 * O progresso fica no banco (generation_jobs) e o front-end consulta o status.
 */
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import {
  cards,
  generationJobs,
  materials,
  reviews,
  type BloomLevel,
  type GenerationParams,
  type QuestionType,
} from '../../db/schema.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { defaultRng } from '../../lib/random.js';
import { getLlmClient, LlmError } from '../llm/index.js';
import { BLOOM_LEVELS, DEFAULT_BLOOM_LEVELS, QUESTION_TYPES } from './bloom.js';
import { allocateAcrossChunks, batches, chunkText } from './chunking.js';
import { generateQuestionsForChunk } from './generator.js';
import { PROMPT_VERSION, type DifficultyTarget } from './prompts.js';
import { countRejections } from './validate.js';

export interface GenerationRequest {
  count?: number;
  bloomLevels?: BloomLevel[];
  types?: QuestionType[];
  difficulty?: GenerationParams['difficulty'];
  focus?: string | null;
}

/** Sugestão de quantidade: ~1 pergunta a cada 120 palavras, entre 5 e 20. */
export function suggestedQuestionCount(wordCount: number): number {
  return Math.max(5, Math.min(20, Math.round(wordCount / 120)));
}

/**
 * Dificuldade adaptativa ("questionários adaptativos"): com base no histórico
 * do estudante NESTE material, ajusta a dificuldade pedida ao LLM para manter
 * as perguntas na zona de dificuldade desejável.
 */
export async function resolveDifficulty(
  userId: string,
  materialId: string,
  requested: GenerationParams['difficulty'],
): Promise<DifficultyTarget> {
  if (requested !== 'auto') return requested;
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      passed: sql<number>`count(*) filter (where ${reviews.quality} >= 3)::int`,
    })
    .from(reviews)
    .where(
      and(
        eq(reviews.userId, userId),
        eq(reviews.materialId, materialId),
        eq(reviews.isRedrill, false),
        sql`${reviews.quality} is not null`,
      ),
    );
  if (!row || row.total < 10) return 'standard';
  const accuracy = row.passed / row.total;
  if (accuracy >= 0.85) return 'harder';
  if (accuracy <= 0.6) return 'easier';
  return 'standard';
}

const activeJobs = new Map<string, Promise<void>>();

export async function createGenerationJob(userId: string, materialId: string, req: GenerationRequest) {
  const [material] = await db
    .select({ id: materials.id, wordCount: materials.wordCount })
    .from(materials)
    .where(and(eq(materials.id, materialId), eq(materials.userId, userId)))
    .limit(1);
  if (!material) throw notFound('Material não encontrado.');

  const [running] = await db
    .select({ id: generationJobs.id })
    .from(generationJobs)
    .where(and(eq(generationJobs.materialId, materialId), inArray(generationJobs.status, ['queued', 'running'])))
    .limit(1);
  if (running) throw badRequest('Já existe uma geração em andamento para este material. Aguarde terminar.');

  const count = Math.min(env.generationMaxQuestions, Math.max(1, req.count ?? suggestedQuestionCount(material.wordCount)));
  const bloomLevels = (req.bloomLevels?.length ? req.bloomLevels : DEFAULT_BLOOM_LEVELS).filter((l) => BLOOM_LEVELS.includes(l));
  const types = (req.types?.length ? req.types : [...QUESTION_TYPES]).filter((t) => QUESTION_TYPES.includes(t));
  if (bloomLevels.length === 0) throw badRequest('Escolha pelo menos um nível da Taxonomia de Bloom.');
  if (types.length === 0) throw badRequest('Escolha pelo menos um tipo de pergunta.');

  const difficulty = req.difficulty ?? 'auto';
  const resolvedDifficulty = await resolveDifficulty(userId, materialId, difficulty);
  const client = getLlmClient();

  const params: GenerationParams = {
    count,
    bloomLevels: BLOOM_LEVELS.filter((l) => bloomLevels.includes(l)),
    types: QUESTION_TYPES.filter((t) => types.includes(t)),
    difficulty,
    resolvedDifficulty,
    focus: req.focus?.trim() || null,
  };

  const [job] = await db
    .insert(generationJobs)
    .values({
      userId,
      materialId,
      status: 'queued',
      provider: client?.provider ?? 'demo',
      model: client?.model ?? 'heuristico-local',
      promptVersion: PROMPT_VERSION,
      params,
    })
    .returning();

  const promise = runGenerationJob(job!.id)
    .catch((err) => logger.error({ err, jobId: job!.id }, 'Falha inesperada no job de geração'))
    .finally(() => activeJobs.delete(job!.id));
  activeJobs.set(job!.id, promise);
  return job!;
}

/** Aguarda um job em execução neste processo (usado em testes). */
export async function awaitJob(jobId: string): Promise<void> {
  await activeJobs.get(jobId);
}

function friendlyError(err: unknown): string {
  if (err instanceof LlmError) {
    if (err.status === 401 || err.status === 403) return 'A chave de API do provedor de IA é inválida ou não tem permissão.';
    if (err.status === 429)
      return 'O provedor de IA limitou as requisições (cota ou limite de taxa). Tente novamente mais tarde.';
    if (err.status === 404) return 'O modelo de IA configurado não foi encontrado. Verifique LLM_MODEL.';
    return err.message;
  }
  return 'Falha inesperada ao gerar as perguntas.';
}

export async function runGenerationJob(jobId: string): Promise<void> {
  const [job] = await db.select().from(generationJobs).where(eq(generationJobs.id, jobId)).limit(1);
  if (!job || job.status !== 'queued') return;
  const [material] = await db.select().from(materials).where(eq(materials.id, job.materialId)).limit(1);
  if (!material) return;

  const params = job.params;
  const chunks = chunkText(material.content);
  const allocation = allocateAcrossChunks(params.count, chunks);
  await db
    .update(generationJobs)
    .set({ status: 'running', startedAt: new Date(), chunksTotal: allocation.filter((n) => n > 0).length })
    .where(eq(generationJobs.id, jobId));

  const existing = await db
    .select({ question: cards.question })
    .from(cards)
    .where(eq(cards.materialId, material.id))
    .orderBy(desc(cards.createdAt));
  const avoid = existing.map((e) => e.question);

  const client = getLlmClient();
  const rng = defaultRng;
  let created = 0;
  let rejectedTotal = 0;
  const rejectionReasons: Record<string, number> = {};
  const keyConcepts = new Set<string>();
  let inputTokens = 0;
  let outputTokens = 0;
  let latencyMs = 0;
  let chunksDone = 0;
  let lastError: unknown = null;

  for (let ci = 0; ci < chunks.length; ci++) {
    const target = allocation[ci]!;
    if (target === 0) continue;
    for (const [bi, size] of batches(target).entries()) {
      try {
        const out = await generateQuestionsForChunk(
          {
            title: material.title,
            chunk: chunks[ci]!,
            totalChunks: chunks.length,
            count: size,
            bloomLevels: params.bloomLevels,
            types: params.types,
            difficulty: params.resolvedDifficulty ?? 'standard',
            focus: params.focus,
            avoidQuestions: avoid,
            purpose: 'study',
            rotate: ci + bi,
          },
          client,
          rng,
        );
        inputTokens += out.usage.inputTokens;
        outputTokens += out.usage.outputTokens;
        latencyMs += out.latencyMs;
        out.keyConcepts.forEach((k) => keyConcepts.add(k));
        rejectedTotal += out.rejected.length;
        for (const [k, v] of Object.entries(countRejections(out.rejected))) rejectionReasons[k] = (rejectionReasons[k] ?? 0) + v;

        // Descarta o excedente, se o modelo gerou mais do que o pedido.
        const accepted = out.accepted.slice(0, size);
        if (accepted.length > 0) {
          await db.insert(cards).values(
            accepted.map((q) => ({
              userId: job.userId,
              materialId: material.id,
              generationJobId: job.id,
              origin: client ? ('llm' as const) : ('demo' as const),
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
              fidelityScore: q.fidelityScore,
            })),
          );
          created += accepted.length;
          avoid.push(...accepted.map((q) => q.question));
        }
      } catch (err) {
        lastError = err;
        logger.warn({ err, jobId, chunk: ci }, 'Falha ao gerar perguntas para um bloco');
        // Erros não recuperáveis (chave inválida, modelo inexistente) interrompem o job.
        if (err instanceof LlmError && !err.retryable && [400, 401, 403, 404].includes(err.status ?? 0)) break;
      }
    }
    chunksDone++;
    await db
      .update(generationJobs)
      .set({
        chunksDone,
        questionsCreated: created,
        questionsRejected: rejectedTotal,
        rejectionReasons,
        inputTokens,
        outputTokens,
        latencyMs,
      })
      .where(eq(generationJobs.id, jobId));
    if (lastError instanceof LlmError && !lastError.retryable && [400, 401, 403, 404].includes(lastError.status ?? 0)) break;
  }

  const failed = created === 0;
  await db
    .update(generationJobs)
    .set({
      status: failed ? 'failed' : 'succeeded',
      error: failed
        ? lastError
          ? friendlyError(lastError)
          : 'Nenhuma pergunta válida foi gerada. Tente um texto mais longo ou outros parâmetros.'
        : lastError
          ? `Geração parcial: ${friendlyError(lastError)}`
          : null,
      keyConcepts: [...keyConcepts].slice(0, 20),
      questionsCreated: created,
      questionsRejected: rejectedTotal,
      rejectionReasons,
      inputTokens,
      outputTokens,
      latencyMs,
      finishedAt: new Date(),
    })
    .where(eq(generationJobs.id, jobId));
}

export async function getJob(userId: string, jobId: string) {
  const [job] = await db
    .select()
    .from(generationJobs)
    .where(and(eq(generationJobs.id, jobId), eq(generationJobs.userId, userId)))
    .limit(1);
  if (!job) throw notFound('Geração não encontrada.');
  return job;
}

/** Na inicialização, marca como falhos os jobs interrompidos por uma reinicialização do servidor. */
export async function failInterruptedJobs(): Promise<number> {
  const rows = await db
    .update(generationJobs)
    .set({
      status: 'failed',
      error: 'A geração foi interrompida (o servidor reiniciou). Tente novamente.',
      finishedAt: new Date(),
    })
    .where(inArray(generationJobs.status, ['queued', 'running']))
    .returning({ id: generationJobs.id });
  return rows.length;
}
