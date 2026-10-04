/**
 * Verifica a configuração do provedor de IA e mostra as perguntas geradas
 * para um texto (sem precisar do banco nem da interface).
 *
 *   npm run llm:check -w apps/api
 *   npm run llm:check -w apps/api -- caminho/do/texto.txt 8
 *
 * Útil para validar a chave de API e para inspecionar a qualidade das
 * perguntas ao ajustar o prompt (src/modules/generation/prompts.ts).
 */
import fs from 'node:fs';
import { SAMPLE_PHOTOSYNTHESIS } from '../db/sample-texts.js';
import { defaultRng } from '../lib/random.js';
import { chunkText } from '../modules/generation/chunking.js';
import { generateQuestionsForChunk } from '../modules/generation/generator.js';
import { PROMPT_VERSION } from '../modules/generation/prompts.js';
import { gradeShortAnswer } from '../modules/grading/grading.service.js';
import { getLlmClient, llmStatus } from '../modules/llm/index.js';

async function main() {
  const [file, countArg] = process.argv.slice(2);
  const text = file ? fs.readFileSync(file, 'utf8') : SAMPLE_PHOTOSYNTHESIS;
  const count = Math.max(1, Math.min(12, Number(countArg ?? 5)));
  const status = llmStatus();

  console.log(`Provedor: ${status.provider} | Modelo: ${status.model} | Prompt: ${PROMPT_VERSION}`);
  if (status.demo) console.log('Atenção: LLM_PROVIDER=demo — usando a heurística local (sem IA).');
  if (!status.configured) {
    console.error('A chave de API do provedor não está configurada. Defina LLM_API_KEY (ou a chave específica) no .env.');
    process.exit(1);
  }

  const [chunk] = chunkText(text);
  if (!chunk) throw new Error('Texto vazio.');
  const started = Date.now();
  const out = await generateQuestionsForChunk(
    {
      title: file ?? 'Fotossíntese (exemplo)',
      chunk,
      totalChunks: 1,
      count,
      bloomLevels: ['remember', 'understand', 'apply', 'analyze'],
      types: ['multiple_choice', 'short_answer', 'true_false'],
      difficulty: 'standard',
      avoidQuestions: [],
      purpose: 'study',
    },
    getLlmClient(),
    defaultRng,
  );

  console.log(`\nConceitos-chave: ${out.keyConcepts.join(', ') || '—'}`);
  console.log(
    `Aceitas: ${out.accepted.length} | Descartadas: ${out.rejected.length} | Tokens: ${out.usage.inputTokens} + ${out.usage.outputTokens} | ${((Date.now() - started) / 1000).toFixed(1)} s\n`,
  );
  out.accepted.forEach((q, i) => {
    console.log(`${i + 1}. [${q.type} · ${q.bloomLevel} · dificuldade ${q.difficulty} · ${q.topic}]`);
    console.log(`   ${q.question}`);
    q.options?.forEach((o, j) => console.log(`   ${j === q.correctOption ? '✔' : ' '} ${String.fromCharCode(65 + j)}) ${o}`));
    if (q.type === 'short_answer') console.log(`   Resposta: ${q.answer}\n   Pontos-chave: ${q.keyPoints.join('; ')}`);
    console.log(`   Explicação: ${q.explanation}`);
    console.log(`   Trecho (fidelidade ${(q.fidelityScore * 100).toFixed(0)}%): "${q.sourceExcerpt}"\n`);
  });
  for (const r of out.rejected) console.log(`Descartada (${r.reason}): ${r.question ?? ''} ${r.detail ? `— ${r.detail}` : ''}`);

  const open = out.accepted.find((q) => q.type === 'short_answer');
  if (open) {
    const g = await gradeShortAnswer({
      question: open.question,
      expectedAnswer: open.answer,
      keyPoints: open.keyPoints,
      sourceExcerpt: open.sourceExcerpt,
      userAnswer: open.answer
        .split(' ')
        .slice(0, Math.ceil(open.answer.split(' ').length / 2))
        .join(' '),
    });
    console.log(
      `\nTeste de correção (resposta incompleta): ${g.verdict} · ${(g.score * 100).toFixed(0)}% · ${g.method} — ${g.feedback}`,
    );
  }
}

main().catch((err) => {
  console.error('Falha:', err instanceof Error ? err.message : err);
  process.exit(1);
});
