/**
 * System Usability Scale (SUS) — Brooke (1996).
 * 10 itens em escala Likert de 1 (discordo totalmente) a 5 (concordo totalmente).
 * Pontuação: itens ímpares contribuem (resposta − 1); itens pares, (5 − resposta);
 * a soma é multiplicada por 2,5, resultando em 0–100.
 */
export const SUS_ITEMS = [
  'Eu acho que gostaria de usar esta plataforma com frequência.',
  'Eu achei a plataforma desnecessariamente complexa.',
  'Eu achei a plataforma fácil de usar.',
  'Eu acho que precisaria do apoio de uma pessoa com conhecimentos técnicos para usar a plataforma.',
  'Eu achei que as várias funções da plataforma estão bem integradas.',
  'Eu achei que há muita inconsistência na plataforma.',
  'Eu imagino que a maioria das pessoas aprenderia a usar esta plataforma rapidamente.',
  'Eu achei a plataforma muito complicada de usar.',
  'Eu me senti muito confiante usando a plataforma.',
  'Eu precisei aprender muitas coisas antes de conseguir usar a plataforma.',
] as const;

export function susScore(answers: readonly number[]): number {
  if (answers.length !== 10 || answers.some((a) => !Number.isInteger(a) || a < 1 || a > 5)) {
    throw new RangeError('O SUS exige 10 respostas inteiras de 1 a 5.');
  }
  const sum = answers.reduce((acc, a, i) => acc + (i % 2 === 0 ? a - 1 : 5 - a), 0);
  return sum * 2.5;
}

/**
 * Faixas de interpretação pelas médias SUS dos adjetivos de Bangor, Kortum e Miller (2009):
 * péssimo (awful) abaixo de 35,7; ruim (poor) 35,7; razoável (OK) 50,9; bom (good) 71,4;
 * excelente (excellent) 85,5 (média de referência ≈ 68; Sauro, 2011).
 */
export function susGrade(score: number): string {
  if (score >= 85.5) return 'Excelente';
  if (score >= 71.4) return 'Bom';
  if (score >= 50.9) return 'Razoável (OK)';
  if (score >= 35.7) return 'Ruim';
  return 'Péssimo';
}
