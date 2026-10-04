import type { BloomLevel, CourseModality, Maturity, QuestionType } from './types';

export const APP_NAME = 'Engrama';

/** Modalidade do curso (opcional): usada para comparar estudantes presenciais e a distância na pesquisa. */
export const COURSE_MODALITY: Record<CourseModality, { label: string; short: string }> = {
  presencial: { label: 'Presencial', short: 'Presencial' },
  ead: { label: 'A distância (EAD)', short: 'EAD' },
};

export const BLOOM_ORDER: BloomLevel[] = ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'];

export const BLOOM: Record<BloomLevel, { label: string; description: string; badge: string }> = {
  remember: {
    label: 'Lembrar',
    description: 'Recuperar fatos, termos e conceitos.',
    badge: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  },
  understand: {
    label: 'Compreender',
    description: 'Explicar ideias com as próprias palavras.',
    badge: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300',
  },
  apply: {
    label: 'Aplicar',
    description: 'Usar o conceito em uma situação nova.',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  },
  analyze: {
    label: 'Analisar',
    description: 'Relacionar partes, causas e efeitos.',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  },
  evaluate: {
    label: 'Avaliar',
    description: 'Julgar ou justificar com critérios.',
    badge: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
  },
  create: {
    label: 'Criar',
    description: 'Combinar ideias para propor algo novo.',
    badge: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-300',
  },
};

export const QUESTION_TYPE: Record<QuestionType, { label: string; short: string }> = {
  multiple_choice: { label: 'Múltipla escolha', short: 'Múltipla' },
  short_answer: { label: 'Resposta curta', short: 'Aberta' },
  true_false: { label: 'Verdadeiro ou falso', short: 'V ou F' },
};

export const MATURITY: Record<Maturity, { label: string; description: string }> = {
  new: { label: 'Novas', description: 'Ainda não estudadas.' },
  learning: { label: 'Aprendendo', description: 'Intervalo menor que 6 dias.' },
  young: { label: 'Jovens', description: 'Intervalo de 6 a 20 dias.' },
  mature: { label: 'Maduras', description: 'Intervalo de 21 dias ou mais.' },
};

export const MATURITY_SINGULAR: Record<Maturity, string> = {
  new: 'Nova',
  learning: 'Aprendendo',
  young: 'Jovem',
  mature: 'Madura',
};

/** Escala de qualidade do SM-2 (0–5), com rótulos para a autoavaliação. */
export const QUALITY: { value: number; short: string; description: string; passed: boolean }[] = [
  { value: 0, short: 'Branco', description: 'Não lembrei de nada.', passed: false },
  { value: 1, short: 'Errei', description: 'Errei, mas reconheci a resposta ao vê-la.', passed: false },
  { value: 2, short: 'Quase', description: 'Errei, mas a resposta parecia fácil de lembrar.', passed: false },
  { value: 3, short: 'Difícil', description: 'Acertei com muita dificuldade.', passed: true },
  { value: 4, short: 'Bom', description: 'Acertei após alguma hesitação.', passed: true },
  { value: 5, short: 'Fácil', description: 'Acertei com facilidade.', passed: true },
];

export const DIFFICULTY_LABELS: Record<number, string> = {
  1: 'Muito fácil',
  2: 'Fácil',
  3: 'Média',
  4: 'Difícil',
  5: 'Muito difícil',
};

export const REJECTION_LABELS: Record<string, string> = {
  formato_invalido: 'Formato inválido',
  tipo_invalido: 'Tipo inválido',
  nivel_bloom_invalido: 'Nível de Bloom inválido',
  enunciado_invalido: 'Enunciado inválido',
  alternativas_invalidas: 'Alternativas inválidas',
  resposta_invalida: 'Resposta inválida',
  trecho_nao_encontrado: 'Trecho não encontrado no texto',
  duplicada: 'Duplicada',
};

export const SCIENCE_TIPS: { title: string; text: string; source: string }[] = [
  {
    title: 'Errar faz parte',
    text: 'Condições que tornam a prática mais difícil — como tentar lembrar antes de ver a resposta — prejudicam o desempenho imediato, mas melhoram a retenção de longo prazo.',
    source: 'Bjork (1994) — dificuldades desejáveis',
  },
  {
    title: 'Testar-se vence reler',
    text: 'Estudantes que se testaram lembraram mais do conteúdo uma semana depois do que os que apenas releram, mesmo prevendo o contrário.',
    source: 'Roediger & Karpicke (2006)',
  },
  {
    title: 'Misture os conteúdos',
    text: 'Praticar problemas misturados, em vez de em blocos, ensina a escolher a estratégia certa para cada questão.',
    source: 'Rohrer & Taylor (2007)',
  },
  {
    title: 'Pouco e sempre',
    text: 'Distribuir o estudo em vários dias rende mais do que concentrá-lo em uma única sessão longa.',
    source: 'Rohrer & Taylor (2007) — efeito de espaçamento',
  },
  {
    title: 'Aja sobre o conteúdo',
    text: 'Só aprende quem age sobre o conteúdo, e não quem apenas o observa passivamente.',
    source: 'Held & Hein (1963)',
  },
  {
    title: 'Esforço gera memória',
    text: 'O esforço para compreender — mesmo antes de chegar à resposta — torna a lembrança mais duradoura.',
    source: 'Auble & Franks (1978)',
  },
];
