import { LlmError } from './types.js';

export interface PostJsonOptions {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  timeoutMs: number;
  retries?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * POST JSON com timeout e novas tentativas (backoff exponencial) para erros
 * transitórios: 408, 409, 429, 5xx e falhas de rede.
 */
export async function postJson<T = unknown>(opts: PostJsonOptions): Promise<T> {
  const retries = opts.retries ?? 2;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(opts.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...opts.headers },
        body: JSON.stringify(opts.body),
        signal: AbortSignal.timeout(opts.timeoutMs),
      });
      const text = await res.text();
      if (!res.ok) {
        const retryable = [408, 409, 429].includes(res.status) || res.status >= 500;
        let message = text;
        try {
          const j = JSON.parse(text) as { error?: { message?: string } | string };
          message = typeof j.error === 'string' ? j.error : (j.error?.message ?? text);
        } catch {
          // mantém o texto bruto
        }
        throw new LlmError(`Erro ${res.status} do provedor de IA: ${message.slice(0, 500)}`, retryable, res.status);
      }
      return JSON.parse(text) as T;
    } catch (err) {
      lastError = err;
      const retryable =
        err instanceof LlmError
          ? err.retryable
          : err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError' || err.name === 'TypeError');
      if (!retryable || attempt === retries) break;
      await sleep(1000 * 3 ** attempt);
    }
  }
  if (lastError instanceof LlmError) throw lastError;
  const msg = lastError instanceof Error ? lastError.message : String(lastError);
  if (lastError instanceof Error && lastError.name === 'TimeoutError') {
    throw new LlmError('O provedor de IA demorou demais para responder (timeout).', true);
  }
  throw new LlmError(`Falha de comunicação com o provedor de IA: ${msg}`, true);
}
