/**
 * Gerador heurístico usado no MODO DEMONSTRAÇÃO (sem chave de API).
 *
 * Não substitui um LLM: produz apenas perguntas de lacuna (cloze), múltipla
 * escolha com distratores tirados do próprio texto e verdadeiro/falso por
 * substituição de termos — todas nos níveis "lembrar"/"compreender". Serve
 * para demonstrar o fluxo completo da plataforma e para testes automatizados.
 * A saída tem o mesmo formato da saída do LLM e passa pela mesma validação.
 *
 * Escolha da lacuna: termos distintivos (estilo TF-IDF) — frequentes o
 * bastante para serem relevantes, mas não onipresentes como a palavra do
 * título —, com preferência por nomes próprios e números.
 */
import type { QuestionType } from '../../db/schema.js';
import { shuffle, type Rng } from '../../lib/random.js';
import { countWords, normalizeForMatch, splitParagraphs, splitSentences, STOPWORDS, stem } from '../../lib/text.js';

interface Term {
  norm: string;
  display: string;
  /** Ocorrências no texto. */
  freq: number;
  /** Número de frases em que aparece. */
  sentenceFreq: number;
  isNumber: boolean;
  isProper: boolean;
  /** Relevância como resposta (lacuna). */
  targetScore: number;
}

interface Candidate {
  sentence: string;
  topic: string;
  paragraph: number;
  terms: Term[];
  score: number;
}

export interface HeuristicInput {
  text: string;
  count: number;
  typeCounts: Partial<Record<QuestionType, number>>;
  rng: Rng;
  avoidQuestions?: string[];
}

const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;
const MAX_SAME_ANSWER = 2;

function isHeading(p: string): boolean {
  return countWords(p) <= 8 && !/[.!?:;]$/.test(p);
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function termRegex(display: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(display)}(?![\\p{L}\\p{N}])`, 'iu');
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Sufixos típicos de substantivos em português (conceitos). */
const NOUN_SUFFIX =
  /(cao|coes|sao|soes|dade|dades|ismo|ismos|ista|istas|encia|encias|ancia|ancias|mento|mentos|agem|agens|ose|oses|ase|ases|ina|inas|oide|oides|plasto|plastos|logia|grafia|ura|uras|eza|ezas|ia|ias|or|ores)$/;
/** Terminações verbais/adverbiais (pouco úteis como resposta). */
const VERB_LIKE = /(ando|endo|indo|aram|eram|iram|avam|ava|ado|ada|ados|adas|ido|ida|idos|idas|ar|er|ir|ou|am|em)$/;

function sentencesOf(text: string): string[] {
  // Por parágrafo, para que títulos sem ponto final não se juntem à frase seguinte.
  return splitParagraphs(text).flatMap((p) => (isHeading(p) ? [] : splitSentences(p)));
}

function buildTerms(text: string): Map<string, Term> {
  const terms = new Map<string, Term>();
  const sentences = sentencesOf(text);
  for (const sentence of sentences) {
    const seen = new Set<string>();
    const words = sentence.match(WORD_RE) ?? [];
    words.forEach((w, i) => {
      const norm = normalizeForMatch(w);
      const isNumber = /^\d[\d.,]*$/.test(w);
      if (!norm || STOPWORDS.has(norm)) return;
      if (!isNumber && norm.length < 4) return;
      if (isNumber && w.replace(/\D/g, '').length < 2) return;
      const isProper = i > 0 && /^\p{Lu}/u.test(w) && !/^\p{Lu}+$/u.test(w);
      let t = terms.get(norm);
      if (!t) {
        t = { norm, display: w, freq: 0, sentenceFreq: 0, isNumber, isProper, targetScore: 0 };
        terms.set(norm, t);
      }
      t.freq++;
      if (!isProper && !/^\p{Lu}/u.test(w)) t.isProper = false;
      if (/^\p{Ll}/u.test(w)) t.display = w;
      if (!seen.has(norm)) {
        t.sentenceFreq++;
        seen.add(norm);
      }
    });
  }
  const n = Math.max(1, sentences.length);
  for (const t of terms.values()) {
    if (!isEligibleTarget(t)) {
      t.targetScore = 0;
      continue;
    }
    const spread = t.sentenceFreq / n;
    const idf = Math.sqrt(Math.log(1 + n / t.sentenceFreq)) * (spread > 0.35 ? 0.5 : 1);
    const kind = t.isNumber ? 2 : t.isProper ? 1.8 : NOUN_SUFFIX.test(t.norm) ? 1.3 : VERB_LIKE.test(t.norm) ? 0.35 : 1;
    t.targetScore = (1 + Math.log(t.freq)) * idf * kind * (t.norm.length >= 8 ? 1.15 : 1);
  }
  return terms;
}

function isEligibleTarget(t: Pick<Term, 'norm' | 'freq' | 'isNumber' | 'isProper'>): boolean {
  if (t.norm.endsWith('mente')) return false;
  if (t.isNumber || t.isProper) return true;
  if (t.norm.length < 5) return false;
  return t.freq >= 2 || (t.norm.length >= 7 && NOUN_SUFFIX.test(t.norm));
}

export function heuristicQuestionSet(input: HeuristicInput) {
  const { rng } = input;
  const terms = buildTerms(input.text);
  const byRelevance = [...terms.values()].sort((a, b) => b.freq - a.freq || b.targetScore - a.targetScore);

  // Frases candidatas, com o tópico da seção (título mais próximo) ou o termo mais relevante do parágrafo.
  const candidates: Candidate[] = [];
  let heading: string | null = null;
  splitParagraphs(input.text).forEach((p, pi) => {
    if (isHeading(p)) {
      heading = p.replace(/^\d+(\.\d+)*\s*/, '').trim();
      return;
    }
    const sentences = splitSentences(p);
    const paragraphTerms = new Map<string, number>();
    for (const s of sentences)
      for (const w of s.match(WORD_RE) ?? []) {
        const t = terms.get(normalizeForMatch(w));
        if (t && !t.isNumber) paragraphTerms.set(t.display, (paragraphTerms.get(t.display) ?? 0) + t.targetScore);
      }
    const topTerm = [...paragraphTerms.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const topic = heading ?? (topTerm ? capitalize(topTerm) : 'Geral');
    for (const s of sentences) {
      const wc = countWords(s);
      if (wc < 7 || wc > 45 || /[:;]$/.test(s)) continue;
      const found = new Map<string, Term>();
      for (const w of s.match(WORD_RE) ?? []) {
        const t = terms.get(normalizeForMatch(w));
        if (t && t.targetScore > 0) found.set(t.norm, t);
      }
      const list = [...found.values()].sort((a, b) => b.targetScore - a.targetScore);
      if (list.length === 0) continue;
      const score = list[0]!.targetScore + 0.3 * (list[1]?.targetScore ?? 0);
      candidates.push({ sentence: s, topic, paragraph: pi, terms: list, score });
    }
  });

  const avoid = (input.avoidQuestions ?? []).map((q) => normalizeForMatch(q));
  const paragraphs = new Set(candidates.map((c) => c.paragraph)).size || 1;
  const perParagraph = Math.max(1, Math.ceil(input.count / paragraphs));
  const usedParagraph = new Map<number, number>();
  const usedAnswer = new Map<string, number>();
  const chosen: { c: Candidate; target: Term }[] = [];

  for (const c of [...candidates].sort((a, b) => b.score - a.score)) {
    if (chosen.length >= input.count) break;
    if ((usedParagraph.get(c.paragraph) ?? 0) >= perParagraph) continue;
    const sNorm = normalizeForMatch(c.sentence).slice(0, 60);
    if (avoid.some((q) => q.includes(sNorm))) continue;
    const target = c.terms.find((t) => (usedAnswer.get(t.norm) ?? 0) < MAX_SAME_ANSWER && (t.norm.length >= 5 || t.isNumber));
    if (!target) continue;
    chosen.push({ c, target });
    usedParagraph.set(c.paragraph, (usedParagraph.get(c.paragraph) ?? 0) + 1);
    usedAnswer.set(target.norm, (usedAnswer.get(target.norm) ?? 0) + 1);
  }
  chosen.sort((a, b) => a.c.paragraph - b.c.paragraph);

  const typePool: QuestionType[] = shuffle(
    (Object.entries(input.typeCounts) as [QuestionType, number][]).flatMap(([t, n]) => Array<QuestionType>(n).fill(t)),
    rng,
  );

  /** Distratores do mesmo "tipo" (número, nome próprio ou termo comum), de tamanho parecido. */
  const distractorsFor = (answer: Term, sentence: string, n: number): string[] => {
    const sNorm = ` ${normalizeForMatch(sentence)} `;
    const eligible = byRelevance.filter(
      (t) =>
        t.targetScore > 0 &&
        (t.isProper || t.isNumber || !VERB_LIKE.test(t.norm)) &&
        t.norm !== answer.norm &&
        stem(t.norm) !== stem(answer.norm) &&
        t.isNumber === answer.isNumber &&
        (t.isNumber || Math.abs(t.norm.length - answer.norm.length) <= 5) &&
        (t.isNumber || t.norm.length >= 5) &&
        !sNorm.includes(` ${t.norm} `),
    );
    const sameKind = eligible.filter((t) => t.isProper === answer.isProper);
    const pool = sameKind.length >= n ? sameKind : eligible;
    return shuffle(pool.slice(0, n * 3), rng)
      .slice(0, n)
      .map((t) => t.display);
  };

  const questions = chosen.map(({ c, target }, i) => {
    const re = termRegex(target.display);
    const match = c.sentence.match(re);
    const answerText = match ? match[0] : target.display;
    const cloze = c.sentence.replace(re, '_____');
    const excerpt = c.sentence.length > 300 ? c.sentence.slice(0, 300).replace(/\s+\S*$/, '') : c.sentence;
    let type = typePool[i] ?? 'short_answer';
    const distractors = distractorsFor(target, c.sentence, 3);
    if (type === 'multiple_choice' && distractors.length < 3) type = 'short_answer';
    if (type === 'true_false' && distractors.length < 1 && rng() < 0.5) type = 'short_answer';
    const difficulty = target.isProper || target.isNumber ? 3 : target.freq >= 3 ? 2 : 3;

    if (type === 'multiple_choice') {
      return {
        type,
        bloom_level: 'remember',
        difficulty,
        topic: c.topic,
        question: `Qual termo completa corretamente a frase? “${cloze}”`,
        options: [answerText, ...distractors],
        correct_option_index: 0,
        answer: answerText,
        key_points: [],
        explanation: `O termo correto é “${answerText}”, como diz o trecho do material abaixo.`,
        source_excerpt: excerpt,
      };
    }
    if (type === 'true_false') {
      const makeFalse = distractors.length > 0 && rng() < 0.5;
      const statement = makeFalse ? c.sentence.replace(re, distractors[0]!) : c.sentence;
      return {
        type,
        bloom_level: 'understand',
        difficulty: 2,
        topic: c.topic,
        question: `Verdadeiro ou falso? “${statement}”`,
        options: [],
        correct_option_index: -1,
        answer: makeFalse ? 'false' : 'true',
        key_points: [],
        explanation: makeFalse
          ? `Falso: o material fala em “${answerText}”, não em “${distractors[0]}”.`
          : `Verdadeiro: a afirmação corresponde ao material.`,
        source_excerpt: excerpt,
      };
    }
    return {
      type: 'short_answer',
      bloom_level: 'remember',
      difficulty: difficulty + 1 > 5 ? 5 : difficulty + 1,
      topic: c.topic,
      question: `Complete a lacuna: “${cloze}”`,
      options: [],
      correct_option_index: -1,
      answer: answerText,
      key_points: [answerText],
      explanation: `A lacuna corresponde a “${answerText}”.`,
      source_excerpt: excerpt,
    };
  });

  return {
    key_concepts: byRelevance
      .filter((t) => !t.isNumber && t.freq >= 2)
      .slice(0, 8)
      .map((t) => t.display),
    questions,
  };
}
