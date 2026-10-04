/**
 * Algoritmo SM-2 (Woźniak, 1990), implementado conforme a descrição original
 * do SuperMemo 2:
 *
 *  1. Todo item começa com fator de facilidade EF = 2,5.
 *  2. Intervalos: I(1) = 1 dia, I(2) = 6 dias, I(n) = I(n-1) × EF para n > 2
 *     (frações são arredondadas para cima).
 *  3. Após cada repetição a qualidade q ∈ {0..5} é avaliada e o EF é ajustado:
 *        EF' = EF + (0,1 − (5 − q) × (0,08 + (5 − q) × 0,02)),   EF' ≥ 1,3
 *  4. Se q < 3, as repetições recomeçam do início (I(1), I(2)...) sem
 *     reiniciar o EF.
 *  5. No mesmo dia, os itens com q < 4 são repetidos até obterem q ≥ 4
 *     ("re-drill"). Essas repetições NÃO alteram o agendamento — veja
 *     `needsRedrill` e o módulo de sessões de estudo.
 *
 * Escala de qualidade (q):
 *   5 resposta perfeita
 *   4 resposta correta após hesitação
 *   3 resposta correta lembrada com dificuldade séria
 *   2 resposta incorreta, mas a correta pareceu fácil ao ser vista
 *   1 resposta incorreta; a correta foi reconhecida ao ser vista
 *   0 "branco" total
 */

export const SM2_INITIAL_EASE = 2.5;
export const SM2_MIN_EASE = 1.3;
export const SM2_FIRST_INTERVAL = 1;
export const SM2_SECOND_INTERVAL = 6;
export const SM2_PASS_THRESHOLD = 3;
export const SM2_REDRILL_THRESHOLD = 4;

export type Quality = 0 | 1 | 2 | 3 | 4 | 5;

export interface Sm2State {
  /** Número de repetições bem-sucedidas consecutivas (n). */
  repetitions: number;
  /** Fator de facilidade (EF). */
  easeFactor: number;
  /** Intervalo atual, em dias. */
  intervalDays: number;
}

export interface Sm2Result extends Sm2State {
  /** true se q ≥ 3 (item lembrado). */
  passed: boolean;
  /** Variação aplicada ao EF. */
  easeDelta: number;
}

export function isQuality(q: unknown): q is Quality {
  return typeof q === 'number' && Number.isInteger(q) && q >= 0 && q <= 5;
}

/** Variação do EF para uma dada qualidade: +0,10 (q=5), 0 (4), −0,14 (3), −0,32 (2), −0,54 (1), −0,80 (0). */
export function easeDelta(q: Quality): number {
  const d = 5 - q;
  return 0.1 - d * (0.08 + d * 0.02);
}

const round4 = (x: number) => Math.round(x * 10_000) / 10_000;

/** Aplica uma revisão ao estado SM-2 de um item e devolve o novo estado. */
export function sm2(state: Sm2State, quality: Quality): Sm2Result {
  if (!isQuality(quality)) throw new RangeError(`Qualidade inválida: ${quality}. Use um inteiro de 0 a 5.`);

  const passed = quality >= SM2_PASS_THRESHOLD;
  let repetitions: number;
  let intervalDays: number;

  if (passed) {
    if (state.repetitions <= 0) intervalDays = SM2_FIRST_INTERVAL;
    else if (state.repetitions === 1) intervalDays = SM2_SECOND_INTERVAL;
    else intervalDays = Math.ceil(round4(Math.max(state.intervalDays, 1) * state.easeFactor));
    repetitions = state.repetitions + 1;
  } else {
    repetitions = 0;
    intervalDays = SM2_FIRST_INTERVAL;
  }

  const delta = easeDelta(quality);
  const easeFactor = round4(Math.max(SM2_MIN_EASE, state.easeFactor + delta));

  return { repetitions, easeFactor, intervalDays, passed, easeDelta: round4(delta) };
}

/** Passo 7 do SM-2: itens com nota < 4 devem ser repetidos ainda na mesma sessão. */
export function needsRedrill(quality: Quality): boolean {
  return quality < SM2_REDRILL_THRESHOLD;
}

export function initialSm2State(): Sm2State {
  return { repetitions: 0, easeFactor: SM2_INITIAL_EASE, intervalDays: 0 };
}

/** Simula uma sequência de notas — útil para documentação e testes. */
export function simulate(qualities: Quality[], start: Sm2State = initialSm2State()): Sm2Result[] {
  const out: Sm2Result[] = [];
  let s = start;
  for (const q of qualities) {
    const r = sm2(s, q);
    out.push(r);
    s = r;
  }
  return out;
}
