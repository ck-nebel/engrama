/**
 * Fábrica do cliente de LLM a partir da configuração (LLM_PROVIDER).
 * No modo "demo" não há cliente: a geração e a correção usam heurísticas
 * locais, o que permite executar e testar a plataforma sem chave de API.
 */
import { env } from '../../config/env.js';
import { AnthropicClient } from './providers/anthropic.js';
import { GeminiClient } from './providers/gemini.js';
import { OpenAiClient } from './providers/openai.js';
import type { LlmClient } from './types.js';

let cached: LlmClient | null | undefined;
let override: LlmClient | null | undefined;

export function createLlmClient(): LlmClient | null {
  const c = env.llm;
  const common = {
    apiKey: c.apiKey,
    model: c.model,
    baseUrl: c.baseUrl,
    timeoutMs: c.timeoutMs,
    maxOutputTokens: c.maxOutputTokens,
    temperature: c.temperature,
  };
  switch (c.provider) {
    case 'openai':
      return new OpenAiClient({ ...common, compatible: false });
    case 'openai-compatible':
      return new OpenAiClient({ ...common, compatible: true });
    case 'anthropic':
      return new AnthropicClient(common);
    case 'gemini':
      return new GeminiClient(common);
    case 'demo':
    default:
      return null;
  }
}

export function getLlmClient(): LlmClient | null {
  if (override !== undefined) return override;
  if (cached === undefined) cached = createLlmClient();
  return cached;
}

/** Substitui o cliente (testes e seed). `undefined` volta a usar a configuração. */
export function overrideLlmClient(client: LlmClient | null | undefined): void {
  override = client;
}

export function llmStatus() {
  const client = getLlmClient();
  const needsKey = ['openai', 'anthropic', 'gemini'].includes(env.llm.provider);
  return {
    provider: client?.provider ?? 'demo',
    model: client?.model ?? env.llm.model,
    demo: client === null,
    configured: client === null ? true : !needsKey || Boolean(env.llm.apiKey),
    grading: client === null ? 'heuristic' : env.llm.grading,
  };
}

export * from './types.js';
