/**
 * Validação e normalização da saída do LLM.
 *
 * Mesmo com saída estruturada, modelos podem errar: alternativas numeradas,
 * índice 1-based, V/F escrito em português, trecho de origem parafraseado
 * etc. Esta etapa corrige o que é seguro corrigir e descarta o restante,
 * registrando o motivo — dados úteis para avaliar a qualidade da geração.
 *
 * Também embaralha as alternativas no servidor: LLMs tendem a posicionar a
 * resposta correta sempre nas mesmas letras.
 */
import { z } from 'zod';
import type { BloomLevel, QuestionType } from '../../db/schema.js';
import { shuffle, type Rng } from '../../lib/random.js';
import { excerptFidelity, normalizeForMatch, textSimilarity } from '../../lib/text.js';
import { parseBloomLevel, parseQuestionType } from './bloom.js';

export const TRUE_FALSE_OPTIONS = ['Verdadeiro', 'Falso'] as const;

export interface CandidateQuestion {
  type: QuestionType;
  bloomLevel: BloomLevel;
  difficulty: number;
  topic: string;
  question: string;
  options: string[] | null;
  correctOption: number | null;
  answer: string;
  keyPoints: string[];
  explanation: string;
  sourceExcerpt: string;
  fidelityScore: number;
}

export type RejectionReason =
  | 'formato_invalido'
  | 'tipo_invalido'
  | 'nivel_bloom_invalido'
  | 'enunciado_invalido'
  | 'alternativas_invalidas'
  | 'resposta_invalida'
  | 'trecho_nao_encontrado'
  | 'duplicada';

export interface Rejection {
  reason: RejectionReason;
  question?: string;
  detail?: string;
}

export interface NormalizedSet {
  keyConcepts: string[];
  accepted: CandidateQuestion[];
  rejected: Rejection[];
}

/** Abaixo deste valor, o trecho citado não foi localizado no texto e a pergunta é descartada. */
export const MIN_FIDELITY = 0.35;

const stringish = z.union([z.string(), z.number(), z.boolean()]).transform((v) => String(v));

const rawQuestionSchema = z.object({
  type: z.string(),
  bloom_level: z.string(),
  difficulty: z.union([z.number(), z.string()]).optional().nullable(),
  topic: z.string().optional().nullable(),
  question: z.string(),
  options: z.array(stringish).optional().nullable(),
  correct_option_index: z.union([z.number(), z.string()]).optional().nullable(),
  answer: stringish.optional().nullable(),
  key_points: z.array(stringish).optional().nullable(),
  explanation: z.string().optional().nullable(),
  source_excerpt: z.string().optional().nullable(),
});

const rawSetSchema = z.object({
  key_concepts: z.array(stringish).optional().nullable(),
  questions: z.array(z.unknown()),
});

export function isQuestionSetShape(data: unknown): boolean {
  return rawSetSchema.safeParse(data).success;
}

const OPTION_LABEL = /^\s*(?:\(?[A-Ea-e1-5][).:\-–]|\([A-Ea-e1-5]\))\s+/;

function cleanOption(s: string): string {
  return s.replace(OPTION_LABEL, '').replace(/\s+/g, ' ').trim();
}

function parseBool(s: string): boolean | null {
  const v = normalizeForMatch(s);
  if (/^(true|verdadeir[oa]|v|sim|correto|certo|t)$/.test(v)) return true;
  if (/^(false|fals[oa]|f|nao|incorreto|errado)$/.test(v)) return false;
  return null;
}

function clampDifficulty(v: unknown): number {
  const n = typeof v === 'string' ? parseInt(v, 10) : typeof v === 'number' ? Math.round(v) : NaN;
  if (!Number.isFinite(n)) return 3;
  return Math.min(5, Math.max(1, n));
}

function cleanTopic(t: string | null | undefined): string {
  const s = (t ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.:;]+$/, '');
  if (!s) return 'Geral';
  const capped = s.length > 60 ? s.slice(0, 60).trimEnd() : s;
  return capped.charAt(0).toUpperCase() + capped.slice(1);
}

export function normalizeQuestion(
  raw: unknown,
  ctx: { sourceText: string; rng: Rng; minFidelity?: number },
): CandidateQuestion | Rejection {
  const parsed = rawQuestionSchema.safeParse(raw);
  if (!parsed.success) return { reason: 'formato_invalido', detail: parsed.error.issues[0]?.message };
  const q = parsed.data;

  const question = q.question.replace(/\s+/g, ' ').trim();
  const type = parseQuestionType(q.type);
  if (!type) return { reason: 'tipo_invalido', question, detail: q.type };
  const bloomLevel = parseBloomLevel(q.bloom_level);
  if (!bloomLevel) return { reason: 'nivel_bloom_invalido', question, detail: q.bloom_level };
  if (question.length < 8) return { reason: 'enunciado_invalido', question };

  let options: string[] | null = null;
  let correctOption: number | null = null;
  let answer = (q.answer ?? '').replace(/\s+/g, ' ').trim();
  let keyPoints = (q.key_points ?? []).map((k) => k.replace(/\s+/g, ' ').trim()).filter(Boolean);

  if (type === 'multiple_choice') {
    const opts = (q.options ?? []).map(cleanOption);
    const unique = new Set(opts.map((o) => normalizeForMatch(o)));
    if (opts.length < 3 || opts.length > 5 || opts.some((o) => !o) || unique.size !== opts.length) {
      return { reason: 'alternativas_invalidas', question };
    }
    let idx = typeof q.correct_option_index === 'string' ? parseInt(q.correct_option_index, 10) : (q.correct_option_index ?? -1);
    // Se a resposta textual coincide com uma alternativa, ela prevalece (corrige índices 1-based).
    const byAnswer = answer ? opts.findIndex((o) => normalizeForMatch(o) === normalizeForMatch(cleanOption(answer))) : -1;
    if (byAnswer >= 0) idx = byAnswer;
    else if (/^[A-Ea-e]$/.test(answer)) idx = answer.toUpperCase().charCodeAt(0) - 65;
    if (!Number.isInteger(idx) || idx < 0 || idx >= opts.length) return { reason: 'resposta_invalida', question };

    const order = shuffle(
      opts.map((_, i) => i),
      ctx.rng,
    );
    options = order.map((i) => opts[i]!);
    correctOption = order.indexOf(idx);
    answer = options[correctOption]!;
    keyPoints = [];
  } else if (type === 'true_false') {
    const b = parseBool(answer);
    if (b === null) return { reason: 'resposta_invalida', question, detail: answer };
    options = [...TRUE_FALSE_OPTIONS];
    correctOption = b ? 0 : 1;
    answer = b ? TRUE_FALSE_OPTIONS[0] : TRUE_FALSE_OPTIONS[1];
    keyPoints = [];
  } else {
    if (answer.length < 2) return { reason: 'resposta_invalida', question };
    keyPoints = keyPoints.slice(0, 5);
    if (keyPoints.length === 0) keyPoints = [answer];
  }

  const sourceExcerpt = (q.source_excerpt ?? '').replace(/\s+/g, ' ').trim().slice(0, 600);
  const fidelityScore = sourceExcerpt ? excerptFidelity(sourceExcerpt, ctx.sourceText) : 0;
  if (fidelityScore < (ctx.minFidelity ?? MIN_FIDELITY)) {
    return { reason: 'trecho_nao_encontrado', question, detail: sourceExcerpt.slice(0, 120) };
  }

  return {
    type,
    bloomLevel,
    difficulty: clampDifficulty(q.difficulty),
    topic: cleanTopic(q.topic),
    question,
    options,
    correctOption,
    answer,
    keyPoints,
    explanation: (q.explanation ?? '').replace(/\s+/g, ' ').trim(),
    sourceExcerpt,
    fidelityScore,
  };
}

function isRejection(x: CandidateQuestion | Rejection): x is Rejection {
  return 'reason' in x;
}

/** Limiar de similaridade (Jaccard sobre radicais) para considerar duas perguntas duplicadas. */
export const DUPLICATE_THRESHOLD = 0.8;

export function normalizeQuestionSet(
  data: unknown,
  ctx: { sourceText: string; rng: Rng; existingQuestions?: string[]; minFidelity?: number },
): NormalizedSet {
  const set = rawSetSchema.safeParse(data);
  if (!set.success) {
    return { keyConcepts: [], accepted: [], rejected: [{ reason: 'formato_invalido', detail: 'estrutura do conjunto' }] };
  }
  const accepted: CandidateQuestion[] = [];
  const rejected: Rejection[] = [];
  const seen = [...(ctx.existingQuestions ?? [])];

  for (const raw of set.data.questions) {
    const r = normalizeQuestion(raw, ctx);
    if (isRejection(r)) {
      rejected.push(r);
      continue;
    }
    if (seen.some((s) => textSimilarity(s, r.question) >= DUPLICATE_THRESHOLD)) {
      rejected.push({ reason: 'duplicada', question: r.question });
      continue;
    }
    seen.push(r.question);
    accepted.push(r);
  }

  const keyConcepts = (set.data.key_concepts ?? [])
    .map((k) => k.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 15);
  return { keyConcepts, accepted, rejected };
}

export function countRejections(rejected: Rejection[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rejected) out[r.reason] = (out[r.reason] ?? 0) + 1;
  return out;
}
