/**
 * Processamento de texto: normalização, tokenização, similaridade e
 * divisão em frases/parágrafos. Usado na verificação de fidelidade, na
 * deduplicação de perguntas, na correção heurística e no modo demonstração.
 */

const RAW_STOPWORDS = `
a à ao aos aquela aquelas aquele aqueles aquilo as às até com como da das de dela delas dele deles depois do dos e é ela elas ele eles em entre era eram essa essas esse esses esta está estão estas este estes eu foi foram há isso isto já lhe lhes mais mas me mesmo meu meus minha minhas muito na não nas nem no nos nós num numa o os ou para pela pelas pelo pelos por qual quando que quem se sem ser será seu seus só sua suas também te tem têm tinha tu tua tuas um uma umas uns você vocês vos cada onde sobre sob seja sejam são ser pode podem deve devem ainda assim então porque pois tal tais outro outra outros outras todo toda todos todas qualquer quais cujo cuja the of and to in is are was were be been an for on with as by at from that this these those it its or not no but which who what when where how why than then there their they them he she his her we our you your i my me do does did has have had will would can could should may might also into about over after before such other some any all each more most very
`;

export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

export const STOPWORDS: ReadonlySet<string> = new Set(
  RAW_STOPWORDS.split(/\s+/)
    .filter(Boolean)
    .map((w) => stripAccents(w.toLowerCase())),
);

/** Minúsculas, sem acentos, sem pontuação e com espaços colapsados. */
export function normalizeForMatch(s: string): string {
  return stripAccents(s.normalize('NFKC').toLowerCase())
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function tokenize(s: string): string[] {
  const n = normalizeForMatch(s);
  return n ? n.split(' ') : [];
}

/** Radical simplificado: prefixo de 6 letras (robusto a flexões em português). */
export function stem(token: string): string {
  return token.length > 6 ? token.slice(0, 6) : token;
}

export function contentTokens(s: string): string[] {
  return tokenize(s).filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

export function contentStems(s: string): string[] {
  return contentTokens(s).map(stem);
}

export function countWords(s: string): number {
  const m = s.match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu);
  return m ? m.length : 0;
}

/** Coeficiente de Jaccard entre dois conjuntos de tokens. */
export function jaccard(a: Iterable<string>, b: Iterable<string>): number {
  const sa = new Set(a);
  const sb = new Set(b);
  if (sa.size === 0 && sb.size === 0) return 1;
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter++;
  return inter / (sa.size + sb.size - inter);
}

/** Similaridade entre dois enunciados (para deduplicação). */
export function textSimilarity(a: string, b: string): number {
  return jaccard(contentStems(a), contentStems(b));
}

/**
 * Grau (0–1) em que `excerpt` aparece literalmente em `source`.
 * 1 = trecho encontrado (após normalização); valores menores indicam a maior
 * fração das palavras de conteúdo do trecho (sem artigos, preposições etc.)
 * encontrada em uma janela contígua do texto.
 */
export function excerptFidelity(excerpt: string, source: string): number {
  const ne = normalizeForMatch(excerpt);
  if (!ne) return 0;
  const ns = normalizeForMatch(source);
  if (ns.includes(ne)) return 1;

  const e = contentStems(excerpt);
  const s = contentStems(source);
  const m = e.length;
  if (m === 0 || s.length === 0) return 0;

  const need = new Map<string, number>();
  for (const t of e) need.set(t, (need.get(t) ?? 0) + 1);

  const win = new Map<string, number>();
  let matched = 0;
  const add = (t: string) => {
    const c = (win.get(t) ?? 0) + 1;
    win.set(t, c);
    if (c <= (need.get(t) ?? 0)) matched++;
  };
  const remove = (t: string) => {
    const c = win.get(t) ?? 0;
    if (c <= (need.get(t) ?? 0)) matched--;
    win.set(t, c - 1);
  };

  const w = Math.min(m, s.length);
  for (let i = 0; i < w; i++) add(s[i]!);
  let best = matched;
  for (let i = w; i < s.length; i++) {
    add(s[i]!);
    remove(s[i - w]!);
    if (matched > best) best = matched;
  }
  return Math.round((best / m) * 1000) / 1000;
}

/** Divide o texto em parágrafos (blocos separados por linha em branco). */
export function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

const ABBREVIATIONS = [
  'sr',
  'sra',
  'dr',
  'dra',
  'prof',
  'profa',
  'etc',
  'ex',
  'fig',
  'p',
  'pp',
  'vol',
  'n',
  'art',
  'cap',
  'et al',
  'e.g',
  'i.e',
];

/** Divide um texto em frases, tolerando abreviações comuns e números decimais. */
export function splitSentences(text: string): string[] {
  const protectedText = text
    .replace(/\s+/g, ' ')
    .replace(new RegExp(`\\b(${ABBREVIATIONS.map((a) => a.replace('.', '\\.')).join('|')})\\.`, 'gi'), '$1§')
    .replace(/(\d)\.(\d)/g, '$1§$2');
  return protectedText
    .split(/(?<=[.!?…])\s+(?=[\p{Lu}\p{N}"“(])/u)
    .map((s) => s.replace(/§/g, '.').trim())
    .filter((s) => s.length > 0);
}

/** Limpeza de texto extraído de PDF/DOCX. */
export function cleanExtractedText(raw: string): string {
  return (
    raw
      .replace(/^﻿/, '')
      .replace(/\r\n?/g, '\n')
      .replace(/­/g, '') // hífen condicional
      // palavras quebradas com hífen no fim da linha: "exem-\nplo" -> "exemplo"
      .replace(/(\p{Ll})-\n(\p{Ll})/gu, '$1$2')
      .replace(/[ \t\f\v]+/g, ' ')
      .replace(/ *\n */g, '\n')
      // linhas que contêm apenas números de página
      .replace(/^\s*\d{1,4}\s*$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

export function truncate(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + '…';
}
