/**
 * Engenharia de prompt do módulo de geração de perguntas.
 *
 * Cada decisão do prompt remete à fundamentação do projeto:
 *  - Prática de recuperação (Roediger & Karpicke, 2006; Karpicke & Blunt, 2011):
 *    perguntas que exigem EVOCAR a informação, não apenas reconhecê-la.
 *  - Esforço em direção à compreensão / efeito "aha!" (Auble & Franks, 1978;
 *    Auble, Franks & Soraci, 1979): dificuldade desejável — nem trivial, nem
 *    impossível; enunciados parafraseados, sem pistas que entreguem a resposta.
 *  - Taxonomia de Bloom revisada: distribuição explícita por nível cognitivo.
 *  - Feedback explicativo, que amplifica o efeito de teste.
 *  - Fidelidade ao texto: cada pergunta cita o trecho literal que a sustenta,
 *    o que permite a verificação automática (ver `validate.ts`).
 *  - Rótulos de tópico, usados para intercalar a revisão (Rohrer & Taylor, 2007).
 *  - Planejamento explícito dos conceitos-chave antes das perguntas, uma forma
 *    estruturada de raciocínio passo a passo (Wei et al., 2022).
 *
 * A versão do prompt é registrada em cada geração para rastreabilidade.
 */
import type { BloomLevel, QuestionType } from '../../db/schema.js';
import { BLOOM_INFO, QUESTION_TYPE_LABELS } from './bloom.js';

export const PROMPT_VERSION = 'v1.0';

export type DifficultyTarget = 'easier' | 'standard' | 'harder';
export type GenerationPurpose = 'study' | 'assessment';

export const SYSTEM_PROMPT = `Você é um especialista em Psicologia Cognitiva e em elaboração de itens de avaliação educacional.
Sua tarefa é transformar um material de estudo em perguntas de PRÁTICA DE RECUPERAÇÃO (retrieval practice): perguntas que obrigam o estudante a buscar a informação na memória, em vez de apenas reler ou reconhecer o texto.

Regras obrigatórias:
1. FIDELIDADE AO TEXTO: toda pergunta deve ser respondível exclusivamente com base no texto fornecido. Não introduza fatos, números ou exemplos externos que alterem o conteúdo. Em "source_excerpt", copie LITERALMENTE (caractere por caractere) um trecho contínuo do texto, de até 300 caracteres, que sustente a resposta correta.
2. DIFICULDADE DESEJÁVEL: as perguntas não devem ser triviais nem impossíveis. Exija esforço de recuperação: parafraseie em vez de copiar frases do texto no enunciado, não deixe pistas que entreguem a resposta e prefira ideias centrais, relações de causa e efeito, comparações, condições de aplicabilidade e implicações — não detalhes irrelevantes.
3. TAXONOMIA DE BLOOM REVISADA: classifique cada pergunta em "bloom_level" com um dos valores: remember (lembrar), understand (compreender), apply (aplicar), analyze (analisar), evaluate (avaliar) ou create (criar). Siga a distribuição pedida. Perguntas de "apply" devem apresentar uma situação nova em que o conceito do texto precise ser usado. Perguntas de "create" devem ser do tipo short_answer.
4. TIPOS DE PERGUNTA:
   - multiple_choice: exatamente 4 alternativas em "options", apenas UMA correta, indicada em "correct_option_index" (0 a 3). Os distratores devem ser plausíveis — baseados em confusões prováveis sobre o conteúdo —, ter tamanho e estilo semelhantes à alternativa correta e não usar "todas as anteriores" nem "nenhuma das anteriores". Não numere nem rotule as alternativas. Em "answer", repita o texto da alternativa correta.
   - true_false: uma afirmação inequivocamente verdadeira ou falsa segundo o texto. Em "answer", escreva "true" ou "false". Afirmações falsas devem conter um erro conceitual relevante, não uma pegadinha de palavras. Use "options": [] e "correct_option_index": -1.
   - short_answer: pergunta aberta cuja resposta caiba em 1 a 3 frases. Em "answer", escreva a resposta modelo; em "key_points", liste de 1 a 4 ideias essenciais que uma resposta correta deve conter. Use "options": [] e "correct_option_index": -1.
5. FEEDBACK: em "explanation", explique em 1 a 3 frases por que a resposta está correta e, na múltipla escolha, por que os distratores estão errados.
6. TÓPICOS: em "topic", dê um rótulo curto (2 a 5 palavras) para o conceito ou a seção avaliada. Reutilize exatamente o mesmo rótulo para perguntas sobre o mesmo tópico.
7. DIVERSIDADE: distribua as perguntas pelo texto inteiro e não avalie o mesmo fato duas vezes.
8. DIFICULDADE: em "difficulty", estime de 1 (fácil) a 5 (muito difícil) o esforço necessário para um estudante que leu o texto uma vez.
9. IDIOMA: escreva as perguntas no mesmo idioma do texto (por padrão, português do Brasil), com linguagem clara e correta.

Antes das perguntas, preencha "key_concepts" com os conceitos centrais do texto (de 3 a 10 itens). Use essa lista para planejar a cobertura das perguntas.`;

export interface UserPromptInput {
  title: string;
  text: string;
  count: number;
  bloomCounts: Partial<Record<BloomLevel, number>>;
  typeCounts: Partial<Record<QuestionType, number>>;
  difficulty: DifficultyTarget;
  focus?: string | null;
  avoidQuestions?: string[];
  part?: { index: number; total: number };
  purpose?: GenerationPurpose;
}

const DIFFICULTY_HINTS: Record<DifficultyTarget, string> = {
  easier:
    'O estudante tem errado muitas perguntas deste material. Priorize dificuldade 1 a 3, com enunciados diretos, mas ainda exigindo evocação (não reconhecimento trivial).',
  standard: 'Mire a zona de dificuldade desejável: a maioria das perguntas com dificuldade entre 2 e 4.',
  harder:
    'O estudante tem acertado a maioria das perguntas deste material. Priorize dificuldade 3 a 5: mais relações entre conceitos, situações de aplicação, distratores mais próximos e perguntas que exijam discriminar conceitos parecidos.',
};

export function buildUserPrompt(input: UserPromptInput): string {
  const bloomLines = Object.entries(input.bloomCounts)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([level, n]) => {
      const info = BLOOM_INFO[level as BloomLevel];
      return `   - ${level} (${info.label}: ${info.description}): ${n}`;
    })
    .join('\n');
  const typeLines = Object.entries(input.typeCounts)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([type, n]) => `   - ${type} (${QUESTION_TYPE_LABELS[type as QuestionType]}): ${n}`)
    .join('\n');

  const lines: string[] = [];
  lines.push(`Gere exatamente ${input.count} pergunta(s) a partir do texto abaixo.`);
  lines.push('');
  lines.push('1. Distribuição por nível da Taxonomia de Bloom:');
  lines.push(bloomLines);
  lines.push('2. Quantidade aproximada por tipo (combine tipos e níveis da forma mais natural):');
  lines.push(typeLines);
  lines.push(`3. Dificuldade: ${DIFFICULTY_HINTS[input.difficulty]}`);
  if (input.purpose === 'assessment') {
    lines.push(
      '4. Finalidade: TESTE DE RETENÇÃO para pesquisa. Formule itens de avaliação claros e independentes entre si, cobrindo as ideias centrais do texto. Eles devem ser DIFERENTES (em formulação e foco) das perguntas de estudo listadas abaixo, se houver.',
    );
  }
  if (input.focus?.trim()) {
    lines.push(`- Foco pedido pelo estudante (priorize, sem sair do texto): ${input.focus.trim()}`);
  }
  if (input.avoidQuestions && input.avoidQuestions.length > 0) {
    lines.push('- Não repita nem reformule levemente estas perguntas que já existem:');
    for (const q of input.avoidQuestions.slice(0, 40)) lines.push(`   • ${q.replace(/\s+/g, ' ').slice(0, 200)}`);
  }
  lines.push('');
  const part = input.part && input.part.total > 1 ? ` (parte ${input.part.index + 1} de ${input.part.total})` : '';
  lines.push(`Título do material: ${input.title}${part}`);
  lines.push('');
  lines.push('<texto>');
  lines.push(input.text);
  lines.push('</texto>');
  return lines.join('\n');
}

/** JSON Schema compatível com o modo estrito de Structured Outputs. */
export const QUESTION_SET_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['key_concepts', 'questions'],
  properties: {
    key_concepts: { type: 'array', items: { type: 'string' } },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'type',
          'bloom_level',
          'difficulty',
          'topic',
          'question',
          'options',
          'correct_option_index',
          'answer',
          'key_points',
          'explanation',
          'source_excerpt',
        ],
        properties: {
          type: { type: 'string', enum: ['multiple_choice', 'true_false', 'short_answer'] },
          bloom_level: { type: 'string', enum: ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'] },
          difficulty: { type: 'integer', description: '1 (fácil) a 5 (muito difícil)' },
          topic: { type: 'string' },
          question: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          correct_option_index: { type: 'integer' },
          answer: { type: 'string' },
          key_points: { type: 'array', items: { type: 'string' } },
          explanation: { type: 'string' },
          source_excerpt: { type: 'string' },
        },
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Correção de respostas abertas
// ---------------------------------------------------------------------------

export const GRADING_SYSTEM_PROMPT = `Você é um professor que corrige respostas curtas de estudantes durante uma sessão de prática de recuperação.
Compare a resposta do estudante com a resposta esperada e com os pontos-chave. Avalie o SIGNIFICADO, não a forma: aceite paráfrases, sinônimos, erros de ortografia e respostas mais curtas que contenham as ideias essenciais. Não exija informações que não estejam na resposta esperada ou nos pontos-chave.

Critérios:
- "correct": contém todas as ideias essenciais (ou as mais importantes) sem erros conceituais.
- "partial": contém parte das ideias essenciais, ou está correta mas incompleta/imprecisa.
- "incorrect": não contém as ideias essenciais, contradiz o texto ou está em branco.

"score" vai de 0 a 1 e indica a proporção das ideias essenciais presentes (desconte erros conceituais).
"feedback" deve ter 1 ou 2 frases, em português, dirigidas ao estudante (use "você"), dizendo o que acertou e o que faltou — sem repetir a resposta esperada inteira.`;

export function buildGradingPrompt(input: {
  question: string;
  expectedAnswer: string;
  keyPoints: string[];
  sourceExcerpt?: string;
  userAnswer: string;
}): string {
  return [
    `Pergunta: ${input.question}`,
    `Resposta esperada: ${input.expectedAnswer}`,
    `Pontos-chave: ${input.keyPoints.length ? input.keyPoints.map((k) => `\n - ${k}`).join('') : '(não informados)'}`,
    input.sourceExcerpt ? `Trecho do material: "${input.sourceExcerpt}"` : '',
    '',
    `Resposta do estudante: """${input.userAnswer}"""`,
  ]
    .filter((l) => l !== '')
    .join('\n');
}

export const GRADING_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'score', 'feedback', 'missing_points'],
  properties: {
    verdict: { type: 'string', enum: ['correct', 'partial', 'incorrect'] },
    score: { type: 'number' },
    feedback: { type: 'string' },
    missing_points: { type: 'array', items: { type: 'string' } },
  },
};
