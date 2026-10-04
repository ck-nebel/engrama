import { describe, expect, it } from 'vitest';
import { SAMPLE_MEMORY, SAMPLE_PHOTOSYNTHESIS } from '../../src/db/sample-texts.js';
import { seededRng } from '../../src/lib/random.js';
import { countWords } from '../../src/lib/text.js';
import { apportion, parseBloomLevel, parseQuestionType } from '../../src/modules/generation/bloom.js';
import { allocateAcrossChunks, batches, chunkText } from '../../src/modules/generation/chunking.js';
import { generateQuestionsForChunk } from '../../src/modules/generation/generator.js';
import { buildUserPrompt, QUESTION_SET_SCHEMA, SYSTEM_PROMPT } from '../../src/modules/generation/prompts.js';
import { normalizeQuestion, normalizeQuestionSet, type CandidateQuestion } from '../../src/modules/generation/validate.js';
import type { JsonCompletionRequest, LlmClient } from '../../src/modules/llm/types.js';

const SOURCE = SAMPLE_MEMORY;
const ctx = { sourceText: SOURCE, rng: seededRng(5) };

const baseMc = {
  type: 'multiple_choice',
  bloom_level: 'understand',
  difficulty: 3,
  topic: 'efeito de teste',
  question: 'Por que a vantagem da recuperação sobre a releitura só aparece com o tempo?',
  options: [
    'A) Porque a releitura gera fluência imediata',
    'B) Porque testes são mais curtos',
    'C) Porque a memória não muda',
    'D) Porque releitura é ativa',
  ],
  correct_option_index: 0,
  answer: 'Porque a releitura gera fluência imediata',
  key_points: [],
  explanation: 'No teste imediato a releitura parece melhor.',
  source_excerpt: 'no teste feito logo após o estudo, a releitura parecia funcionar melhor',
};

describe('validação da saída do LLM', () => {
  it('remove rótulos das alternativas, embaralha e mantém a correta', () => {
    const counts = [0, 0, 0, 0];
    for (let seed = 0; seed < 40; seed++) {
      const q = normalizeQuestion(baseMc, { sourceText: SOURCE, rng: seededRng(seed) }) as CandidateQuestion;
      expect(q.options).toHaveLength(4);
      expect(q.options!.every((o) => !/^[A-D]\)/.test(o))).toBe(true);
      expect(q.options![q.correctOption!]).toBe('Porque a releitura gera fluência imediata');
      expect(q.answer).toBe(q.options![q.correctOption!]);
      counts[q.correctOption!]!++;
    }
    // O embaralhamento distribui a posição da resposta correta.
    expect(counts.filter((c) => c > 0).length).toBeGreaterThanOrEqual(3);
  });

  it('corrige índice 1-based usando o texto da resposta', () => {
    const q = normalizeQuestion({ ...baseMc, correct_option_index: 1 }, ctx) as CandidateQuestion;
    expect(q.options![q.correctOption!]).toBe('Porque a releitura gera fluência imediata');
  });

  it('aceita letra como resposta e nomes em português para tipo e nível', () => {
    const q = normalizeQuestion(
      { ...baseMc, type: 'Múltipla escolha', bloom_level: 'Compreender', answer: 'A', correct_option_index: null },
      ctx,
    ) as CandidateQuestion;
    expect(q.type).toBe('multiple_choice');
    expect(q.bloomLevel).toBe('understand');
    expect(q.options![q.correctOption!]).toBe('Porque a releitura gera fluência imediata');
  });

  it('normaliza V/F escrito em português', () => {
    const q = normalizeQuestion(
      {
        type: 'true_false',
        bloom_level: 'remember',
        question: 'A intercalação mistura diferentes tipos de problemas durante a prática.',
        answer: 'Verdadeiro',
        source_excerpt: 'a intercalação consiste em misturar diferentes tipos de problemas ou conteúdos durante a prática',
      },
      ctx,
    ) as CandidateQuestion;
    expect(q.options).toEqual(['Verdadeiro', 'Falso']);
    expect(q.correctOption).toBe(0);
  });

  it('resposta curta sem pontos-chave usa a própria resposta', () => {
    const q = normalizeQuestion(
      {
        type: 'short_answer',
        bloom_level: 'remember',
        question: 'Quem criou o algoritmo SM-2 e em que ano?',
        answer: 'Piotr Woźniak, em 1987.',
        source_excerpt: 'O algoritmo SM-2, criado por Piotr Woźniak em 1987',
      },
      ctx,
    ) as CandidateQuestion;
    expect(q.keyPoints).toEqual(['Piotr Woźniak, em 1987.']);
    expect(q.fidelityScore).toBe(1);
  });

  it('descarta perguntas com trecho de origem inventado, alternativas ruins ou tipo desconhecido', () => {
    expect(normalizeQuestion({ ...baseMc, source_excerpt: 'A mitocôndria é a usina de energia da célula.' }, ctx)).toMatchObject({
      reason: 'trecho_nao_encontrado',
    });
    expect(normalizeQuestion({ ...baseMc, options: ['a', 'a', 'b', 'c'] }, ctx)).toMatchObject({
      reason: 'alternativas_invalidas',
    });
    expect(normalizeQuestion({ ...baseMc, correct_option_index: 7, answer: '' }, ctx)).toMatchObject({
      reason: 'resposta_invalida',
    });
    expect(normalizeQuestion({ ...baseMc, type: 'dissertação longa' }, ctx)).toMatchObject({ reason: 'tipo_invalido' });
    expect(normalizeQuestion({ ...baseMc, bloom_level: 'memorizar' }, ctx)).toMatchObject({ reason: 'nivel_bloom_invalido' });
    expect(normalizeQuestion({ foo: 1 }, ctx)).toMatchObject({ reason: 'formato_invalido' });
  });

  it('descarta duplicatas no lote e em relação às perguntas existentes', () => {
    const set = normalizeQuestionSet(
      { key_concepts: ['efeito de teste'], questions: [baseMc, { ...baseMc, question: baseMc.question + ' ' }] },
      { ...ctx, existingQuestions: [] },
    );
    expect(set.accepted).toHaveLength(1);
    expect(set.rejected.map((r) => r.reason)).toEqual(['duplicada']);

    const again = normalizeQuestionSet({ questions: [baseMc] }, { ...ctx, existingQuestions: [baseMc.question] });
    expect(again.accepted).toHaveLength(0);
  });

  it('estrutura inválida do conjunto gera rejeição de formato', () => {
    expect(normalizeQuestionSet({ perguntas: [] }, ctx).rejected[0]!.reason).toBe('formato_invalido');
  });
});

describe('divisão e distribuição', () => {
  it('divide textos longos respeitando o limite de palavras', () => {
    const long = Array.from({ length: 12 }, () => SAMPLE_MEMORY).join('\n\n');
    const chunks = chunkText(long, 1800);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(countWords(c.text)).toBeLessThanOrEqual(1800 * 1.2);
    expect(chunks.reduce((s, c) => s + c.wordCount, 0)).toBe(countWords(long.replace(/\n\s*\n/g, '\n\n')));
  });

  it('texto curto vira um único bloco', () => {
    expect(chunkText(SAMPLE_PHOTOSYNTHESIS)).toHaveLength(1);
  });

  it('distribui perguntas proporcionalmente e espalha quando há poucas', () => {
    const chunks = [300, 300, 600].map((w, i) => ({ index: i, text: '', wordCount: w }));
    expect(allocateAcrossChunks(12, chunks)).toEqual([3, 3, 6]);
    expect(allocateAcrossChunks(2, [...chunks, ...chunks]).filter((n) => n > 0)).toHaveLength(2);
    expect(allocateAcrossChunks(0, chunks)).toEqual([0, 0, 0]);
  });

  it('divide em lotes de no máximo 12', () => {
    expect(batches(25)).toEqual([9, 8, 8]);
    expect(batches(12)).toEqual([12]);
    expect(batches(0)).toEqual([]);
  });

  it('distribui níveis de Bloom com o método dos maiores restos', () => {
    const r = apportion(10, { remember: 1, understand: 1, apply: 1, analyze: 1 });
    expect(Object.values(r).reduce((a, b) => a + b, 0)).toBe(10);
    expect(Math.max(...Object.values(r)) - Math.min(...Object.values(r))).toBeLessThanOrEqual(1);
    const rotated = apportion(10, { remember: 1, understand: 1, apply: 1, analyze: 1 }, 2);
    expect(rotated).not.toEqual(r);
  });

  it('interpreta nomes de níveis e tipos', () => {
    expect(parseBloomLevel('Análise')).toBe('analyze');
    expect(parseBloomLevel('criar')).toBe('create');
    expect(parseQuestionType('verdadeiro ou falso')).toBe('true_false');
    expect(parseQuestionType('resposta curta')).toBe('short_answer');
  });
});

describe('prompt', () => {
  it('inclui quantidades por nível e tipo, foco e perguntas a evitar', () => {
    const p = buildUserPrompt({
      title: 'Memória',
      text: 'texto',
      count: 6,
      bloomCounts: { remember: 3, analyze: 3 },
      typeCounts: { multiple_choice: 4, short_answer: 2 },
      difficulty: 'harder',
      focus: 'curva do esquecimento',
      avoidQuestions: ['O que é memória?'],
      part: { index: 0, total: 2 },
    });
    expect(p).toContain('Gere exatamente 6 pergunta(s)');
    expect(p).toContain('remember (Lembrar');
    expect(p).toContain('multiple_choice (Múltipla escolha): 4');
    expect(p).toContain('curva do esquecimento');
    expect(p).toContain('O que é memória?');
    expect(p).toContain('parte 1 de 2');
    expect(p).toContain('dificuldade 3 a 5');
    expect(SYSTEM_PROMPT).toContain('FIDELIDADE');
  });

  it('o schema é compatível com o modo estrito (todos os campos obrigatórios, sem campos extras)', () => {
    const item = (QUESTION_SET_SCHEMA.properties as any).questions.items;
    expect(item.additionalProperties).toBe(false);
    expect(new Set(item.required)).toEqual(new Set(Object.keys(item.properties)));
  });
});

describe('gerador', () => {
  it('modo demonstração gera perguntas válidas e fiéis ao texto', async () => {
    const [chunk] = chunkText(SAMPLE_PHOTOSYNTHESIS);
    const out = await generateQuestionsForChunk(
      {
        title: 'Fotossíntese',
        chunk: chunk!,
        totalChunks: 1,
        count: 8,
        bloomLevels: ['remember', 'understand'],
        types: ['multiple_choice', 'short_answer', 'true_false'],
        difficulty: 'standard',
        avoidQuestions: [],
        purpose: 'study',
      },
      null,
      seededRng(11),
    );
    expect(out.accepted.length).toBeGreaterThanOrEqual(6);
    expect(out.provider).toBe('demo');
    for (const q of out.accepted) {
      expect(q.fidelityScore).toBe(1);
      expect(q.topic.length).toBeGreaterThan(0);
      if (q.type === 'multiple_choice') expect(q.options![q.correctOption!]).toBe(q.answer);
    }
    expect(out.keyConcepts.length).toBeGreaterThan(0);
  });

  it('com LLM: envia prompt/schema e tenta de novo quando a estrutura vem errada', async () => {
    const calls: JsonCompletionRequest[] = [];
    const fake: LlmClient = {
      provider: 'fake',
      model: 'fake-1',
      async completeJson(req) {
        calls.push(req);
        const data =
          calls.length === 1
            ? { perguntas: [] }
            : { key_concepts: ['efeito de teste'], questions: [baseMc, { ...baseMc, source_excerpt: 'inventado xyz' }] };
        return {
          data,
          raw: JSON.stringify(data),
          provider: 'fake',
          model: 'fake-1',
          usage: { inputTokens: 100, outputTokens: 50 },
          latencyMs: 10,
        };
      },
    };
    const [chunk] = chunkText(SOURCE);
    const out = await generateQuestionsForChunk(
      {
        title: 'Memória',
        chunk: chunk!,
        totalChunks: 1,
        count: 2,
        bloomLevels: ['understand'],
        types: ['multiple_choice'],
        difficulty: 'standard',
        avoidQuestions: [],
        purpose: 'study',
      },
      fake,
      seededRng(1),
    );
    expect(calls).toHaveLength(2);
    expect(calls[0]!.system).toBe(SYSTEM_PROMPT);
    expect(calls[0]!.jsonSchema).toBe(QUESTION_SET_SCHEMA);
    expect(calls[1]!.user).toContain('ATENÇÃO');
    expect(out.accepted).toHaveLength(1);
    expect(out.rejected.map((r) => r.reason)).toEqual(['trecho_nao_encontrado']);
    expect(out.usage).toEqual({ inputTokens: 200, outputTokens: 100 });
  });
});
