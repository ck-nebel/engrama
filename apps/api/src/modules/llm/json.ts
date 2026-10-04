/**
 * Extração robusta de JSON de respostas de LLM: remove cercas de código
 * (```json), recorta do primeiro "{" ao último "}" e corrige vírgulas finais.
 */
export function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // continua
  }
  let s = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const firstBrace = s.search(/[[{]/);
  const lastBrace = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  if (firstBrace >= 0 && lastBrace > firstBrace) s = s.slice(firstBrace, lastBrace + 1);
  try {
    return JSON.parse(s);
  } catch {
    // Remove vírgulas antes de } ou ]
    const repaired = s.replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(repaired);
  }
}

/** Instrução acrescentada ao prompt para provedores sem imposição de schema. */
export function schemaInstruction(schema: Record<string, unknown>): string {
  return (
    '\n\nFORMATO DE SAÍDA: responda SOMENTE com um objeto JSON válido (sem texto antes ou depois, ' +
    'sem cercas de código) que siga exatamente este JSON Schema:\n' +
    JSON.stringify(schema)
  );
}
