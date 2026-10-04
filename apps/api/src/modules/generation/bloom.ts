import type { BloomLevel, QuestionType } from '../../db/schema.js';

/** Taxonomia de Bloom revisada (Anderson & Krathwohl, 2001), do nível mais simples ao mais complexo. */
export const BLOOM_LEVELS: readonly BloomLevel[] = ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'];

export const BLOOM_INFO: Record<BloomLevel, { label: string; description: string; verbs: string }> = {
  remember: {
    label: 'Lembrar',
    description: 'recuperar fatos, termos, definições e conceitos básicos',
    verbs: 'definir, identificar, listar, nomear, reconhecer',
  },
  understand: {
    label: 'Compreender',
    description: 'explicar ideias com as próprias palavras, interpretar, resumir e exemplificar',
    verbs: 'explicar, resumir, parafrasear, classificar, exemplificar, comparar',
  },
  apply: {
    label: 'Aplicar',
    description: 'usar um conceito ou procedimento do texto em uma situação nova',
    verbs: 'aplicar, resolver, calcular, prever, demonstrar',
  },
  analyze: {
    label: 'Analisar',
    description: 'decompor em partes, relacionar causas e efeitos, distinguir e inferir',
    verbs: 'diferenciar, relacionar, inferir, organizar, contrastar',
  },
  evaluate: {
    label: 'Avaliar',
    description: 'julgar, justificar ou criticar com base em critérios presentes no texto',
    verbs: 'julgar, justificar, criticar, argumentar, defender',
  },
  create: {
    label: 'Criar',
    description: 'combinar ideias do texto para propor algo novo (hipótese, plano, síntese)',
    verbs: 'propor, planejar, formular, elaborar, sintetizar',
  },
};

export const DEFAULT_BLOOM_LEVELS: BloomLevel[] = ['remember', 'understand', 'apply', 'analyze'];

export const QUESTION_TYPES: readonly QuestionType[] = ['multiple_choice', 'short_answer', 'true_false'];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: 'Múltipla escolha',
  short_answer: 'Resposta curta',
  true_false: 'Verdadeiro ou falso',
};

/**
 * Proporção padrão dos tipos. Perguntas de resposta curta exigem evocação
 * (recall), que produz mais aprendizagem do que o reconhecimento; V/F tem
 * 50% de chance de acerto ao acaso, por isso recebe peso menor.
 */
export const DEFAULT_TYPE_WEIGHTS: Record<QuestionType, number> = {
  multiple_choice: 0.5,
  short_answer: 0.35,
  true_false: 0.15,
};

/**
 * Distribui `total` itens entre categorias proporcionalmente aos pesos
 * (método dos maiores restos). `rotate` desloca a ordem de desempate, para
 * variar quais categorias recebem as sobras em blocos diferentes do texto.
 */
export function apportion<K extends string>(total: number, weights: Partial<Record<K, number>>, rotate = 0): Record<K, number> {
  const keys = (Object.keys(weights) as K[]).filter((k) => (weights[k] ?? 0) > 0);
  const result = {} as Record<K, number>;
  if (keys.length === 0 || total <= 0) {
    for (const k of Object.keys(weights) as K[]) result[k] = 0;
    return result;
  }
  const sum = keys.reduce((s, k) => s + (weights[k] ?? 0), 0);
  const exact = keys.map((k) => ({ k, v: ((weights[k] ?? 0) / sum) * total }));
  let assigned = 0;
  for (const e of exact) {
    result[e.k] = Math.floor(e.v);
    assigned += result[e.k];
  }
  const n = keys.length;
  const rank = (i: number) => (((i - rotate) % n) + n) % n;
  const order = exact
    .map((e, i) => ({ ...e, i, rem: e.v - Math.floor(e.v) }))
    .sort((a, b) => b.rem - a.rem || rank(a.i) - rank(b.i));
  for (let j = 0; assigned < total; j++, assigned++) {
    const e = order[j % order.length]!;
    result[e.k] += 1;
  }
  for (const k of Object.keys(weights) as K[]) result[k] ??= 0;
  return result;
}

/** Pesos iguais para os níveis escolhidos. */
export function evenWeights<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((k) => [k, 1])) as Record<K, number>;
}

/** Pesos padrão restritos aos tipos escolhidos. */
export function typeWeights(types: readonly QuestionType[]): Partial<Record<QuestionType, number>> {
  return Object.fromEntries(types.map((t) => [t, DEFAULT_TYPE_WEIGHTS[t]])) as Partial<Record<QuestionType, number>>;
}

/** Converte nomes em português/inglês para o nível da taxonomia. */
export function parseBloomLevel(value: string): BloomLevel | null {
  const v = value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();
  const map: Record<string, BloomLevel> = {
    remember: 'remember',
    remembering: 'remember',
    knowledge: 'remember',
    lembrar: 'remember',
    recordar: 'remember',
    conhecimento: 'remember',
    understand: 'understand',
    understanding: 'understand',
    comprehension: 'understand',
    compreender: 'understand',
    entender: 'understand',
    compreensao: 'understand',
    apply: 'apply',
    applying: 'apply',
    application: 'apply',
    aplicar: 'apply',
    aplicacao: 'apply',
    analyze: 'analyze',
    analyse: 'analyze',
    analyzing: 'analyze',
    analysis: 'analyze',
    analisar: 'analyze',
    analise: 'analyze',
    evaluate: 'evaluate',
    evaluating: 'evaluate',
    evaluation: 'evaluate',
    avaliar: 'evaluate',
    avaliacao: 'evaluate',
    create: 'create',
    creating: 'create',
    synthesis: 'create',
    criar: 'create',
    sintese: 'create',
    criacao: 'create',
  };
  return map[v] ?? null;
}

export function parseQuestionType(value: string): QuestionType | null {
  const v = value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/[\s/-]+/g, '_');
  if (['multiple_choice', 'multiplechoice', 'mcq', 'multipla_escolha', 'escolha_multipla', 'multiple'].includes(v))
    return 'multiple_choice';
  if (['true_false', 'truefalse', 'tf', 'verdadeiro_falso', 'verdadeiro_ou_falso', 'v_f', 'boolean'].includes(v))
    return 'true_false';
  if (['short_answer', 'shortanswer', 'open', 'open_ended', 'resposta_curta', 'dissertativa', 'aberta'].includes(v))
    return 'short_answer';
  return null;
}
