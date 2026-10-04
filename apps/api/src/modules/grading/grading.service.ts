/**
 * Correção de respostas abertas (resposta curta).
 *
 * Com LLM: avaliação semântica (aceita paráfrases) com feedback ao estudante.
 * Sem LLM, ou se o LLM falhar: heurística de cobertura dos pontos-chave.
 * O feedback imediato e claro amplifica o efeito de teste.
 */
import { z } from 'zod';
import { env } from '../../config/env.js';
import type { GradingMethod } from '../../db/schema.js';
import { logger } from '../../lib/logger.js';
import { contentStems, normalizeForMatch } from '../../lib/text.js';
import { GRADING_SCHEMA, GRADING_SYSTEM_PROMPT, buildGradingPrompt } from '../generation/prompts.js';
import { getLlmClient } from '../llm/index.js';

export type Verdict = 'correct' | 'partial' | 'incorrect';

export interface GradeInput {
  question: string;
  expectedAnswer: string;
  keyPoints: string[];
  sourceExcerpt?: string;
  userAnswer: string;
}

export interface GradeResult {
  verdict: Verdict;
  score: number;
  feedback: string;
  missingPoints: string[];
  method: GradingMethod;
}

const llmGradeSchema = z.object({
  verdict: z.enum(['correct', 'partial', 'incorrect']),
  score: z.coerce.number(),
  feedback: z.string(),
  missing_points: z.array(z.string()).optional().default([]),
});

function verdictFromScore(score: number): Verdict {
  if (score >= 0.75) return 'correct';
  if (score >= 0.4) return 'partial';
  return 'incorrect';
}

/** Fração de radicais de `reference` presentes em `answer` (0–1). */
function coverage(reference: string, answerStems: Set<string>): number {
  const ref = [...new Set(contentStems(reference))];
  if (ref.length === 0) return 0;
  let hit = 0;
  for (const s of ref) if (answerStems.has(s)) hit++;
  return hit / ref.length;
}

export function heuristicGrade(input: GradeInput): GradeResult {
  const answer = input.userAnswer.trim();
  if (!answer) {
    return {
      verdict: 'incorrect',
      score: 0,
      feedback: 'Resposta em branco.',
      missingPoints: input.keyPoints,
      method: 'heuristic',
    };
  }
  if (normalizeForMatch(answer) === normalizeForMatch(input.expectedAnswer)) {
    return { verdict: 'correct', score: 1, feedback: 'Resposta correta!', missingPoints: [], method: 'heuristic' };
  }
  const stems = new Set(contentStems(answer));
  const points = input.keyPoints.length ? input.keyPoints : [input.expectedAnswer];
  const perPoint = points.map((p) => coverage(p, stems));
  const pointsScore = perPoint.reduce((s, c) => s + (c >= 0.5 ? 1 : c), 0) / points.length;
  const answerScore = coverage(input.expectedAnswer, stems);
  const score = Math.round(Math.min(1, Math.max(pointsScore, answerScore)) * 100) / 100;
  const verdict = verdictFromScore(score);
  const missingPoints = points.filter((_, i) => perPoint[i]! < 0.5);
  const feedback =
    verdict === 'correct'
      ? 'Sua resposta contém as ideias principais.'
      : verdict === 'partial'
        ? `Resposta parcialmente correta.${missingPoints.length ? ` Faltou mencionar: ${missingPoints.join('; ')}.` : ''}`
        : 'Sua resposta não contém as ideias esperadas. Compare com a resposta modelo.';
  return { verdict, score, feedback, missingPoints, method: 'heuristic' };
}

export async function gradeShortAnswer(input: GradeInput): Promise<GradeResult> {
  const client = getLlmClient();
  if (!client || env.llm.grading !== 'llm' || !input.userAnswer.trim()) return heuristicGrade(input);
  try {
    const res = await client.completeJson({
      system: GRADING_SYSTEM_PROMPT,
      user: buildGradingPrompt(input),
      schemaName: 'registrar_correcao',
      schemaDescription: 'Registra a correção da resposta do estudante.',
      jsonSchema: GRADING_SCHEMA,
      maxOutputTokens: 600,
    });
    const parsed = llmGradeSchema.parse(res.data);
    const score = Math.min(1, Math.max(0, parsed.score));
    return {
      verdict: parsed.verdict,
      score,
      feedback: parsed.feedback.trim(),
      missingPoints: parsed.missing_points,
      method: 'llm',
    };
  } catch (err) {
    logger.warn({ err }, 'Falha na correção por LLM; usando heurística');
    return heuristicGrade(input);
  }
}
