/** Contrato comum a todos os provedores de LLM. */

export interface JsonCompletionRequest {
  system: string;
  user: string;
  /** Nome da estrutura esperada (usado como nome do schema/ferramenta). */
  schemaName: string;
  schemaDescription?: string;
  /** JSON Schema da saída. Provedores que suportam saída estruturada o impõem. */
  jsonSchema: Record<string, unknown>;
  maxOutputTokens?: number;
  temperature?: number;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface JsonCompletionResult {
  data: unknown;
  raw: string;
  provider: string;
  model: string;
  usage: LlmUsage;
  latencyMs: number;
}

export interface LlmClient {
  readonly provider: string;
  readonly model: string;
  completeJson(req: JsonCompletionRequest): Promise<JsonCompletionResult>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    public readonly retryable = false,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}
