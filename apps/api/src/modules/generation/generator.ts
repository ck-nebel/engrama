/**
 * Geração de perguntas para um bloco de texto, com LLM ou (modo demo) com a
 * heurística local. Ambos os caminhos passam pela mesma validação.
 */
import type { BloomLevel, QuestionType } from '../../db/schema.js';
import type { Rng } from '../../lib/random.js';
import type { LlmClient, LlmUsage } from '../llm/types.js';
import { apportion, evenWeights, typeWeights } from './bloom.js';
import type { TextChunk } from './chunking.js';
import { heuristicQuestionSet } from './heuristic.js';
import { buildUserPrompt, QUESTION_SET_SCHEMA, SYSTEM_PROMPT, type DifficultyTarget, type GenerationPurpose } from './prompts.js';
import { isQuestionSetShape, normalizeQuestionSet, type CandidateQuestion, type Rejection } from './validate.js';

export interface ChunkGenerationInput {
  title: string;
  chunk: TextChunk;
  totalChunks: number;
  count: number;
  bloomLevels: BloomLevel[];
  types: QuestionType[];
  difficulty: DifficultyTarget;
  focus?: string | null;
  avoidQuestions: string[];
  purpose: GenerationPurpose;
  /** Desloca o desempate da distribuição entre blocos. */
  rotate?: number;
}

export interface ChunkGenerationOutput {
  accepted: CandidateQuestion[];
  rejected: Rejection[];
  keyConcepts: string[];
  usage: LlmUsage;
  latencyMs: number;
  provider: string;
  model: string;
}

export async function generateQuestionsForChunk(
  input: ChunkGenerationInput,
  client: LlmClient | null,
  rng: Rng,
): Promise<ChunkGenerationOutput> {
  const bloomCounts = apportion(input.count, evenWeights(input.bloomLevels), input.rotate ?? 0);
  const typeCounts = apportion(input.count, typeWeights(input.types), input.rotate ?? 0);
  const ctx = { sourceText: input.chunk.text, rng, existingQuestions: input.avoidQuestions };

  if (!client) {
    const started = Date.now();
    const raw = heuristicQuestionSet({
      text: input.chunk.text,
      count: input.count,
      typeCounts,
      rng,
      avoidQuestions: input.avoidQuestions,
    });
    const norm = normalizeQuestionSet(raw, ctx);
    return {
      ...norm,
      usage: { inputTokens: 0, outputTokens: 0 },
      latencyMs: Date.now() - started,
      provider: 'demo',
      model: 'heuristico-local',
    };
  }

  const user = buildUserPrompt({
    title: input.title,
    text: input.chunk.text,
    count: input.count,
    bloomCounts,
    typeCounts,
    difficulty: input.difficulty,
    focus: input.focus,
    avoidQuestions: input.avoidQuestions,
    part: { index: input.chunk.index, total: input.totalChunks },
    purpose: input.purpose,
  });

  const request = {
    system: SYSTEM_PROMPT,
    user,
    schemaName: 'registrar_perguntas',
    schemaDescription: 'Registra os conceitos-chave e as perguntas de prática de recuperação geradas a partir do texto.',
    jsonSchema: QUESTION_SET_SCHEMA,
  };

  let res = await client.completeJson(request);
  const usage = { ...res.usage };
  let latencyMs = res.latencyMs;

  if (!isQuestionSetShape(res.data)) {
    res = await client.completeJson({
      ...request,
      user:
        user +
        '\n\nATENÇÃO: sua resposta anterior não seguiu a estrutura pedida. Responda somente com o objeto JSON contendo "key_concepts" e "questions".',
    });
    usage.inputTokens += res.usage.inputTokens;
    usage.outputTokens += res.usage.outputTokens;
    latencyMs += res.latencyMs;
  }

  const norm = normalizeQuestionSet(res.data, ctx);
  return { ...norm, usage, latencyMs, provider: res.provider, model: res.model };
}
