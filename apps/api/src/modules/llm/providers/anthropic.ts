/**
 * Provedor Anthropic (Claude) — Messages API.
 * A saída estruturada é obtida forçando o uso de uma ferramenta cujo
 * `input_schema` é o JSON Schema esperado.
 */
import { postJson } from '../http.js';
import { LlmError, type JsonCompletionRequest, type JsonCompletionResult, type LlmClient } from '../types.js';

interface MessagesResponse {
  model?: string;
  stop_reason?: string;
  content?: ({ type: 'tool_use'; name: string; input: unknown } | { type: 'text'; text: string })[];
  usage?: { input_tokens?: number; output_tokens?: number };
}

export interface AnthropicOptions {
  apiKey?: string;
  model: string;
  baseUrl?: string;
  timeoutMs: number;
  maxOutputTokens: number;
  temperature?: number;
}

export class AnthropicClient implements LlmClient {
  readonly provider = 'anthropic';
  readonly model: string;

  constructor(private readonly opts: AnthropicOptions) {
    this.model = opts.model;
  }

  async completeJson(req: JsonCompletionRequest): Promise<JsonCompletionResult> {
    if (!this.opts.apiKey) throw new LlmError('ANTHROPIC_API_KEY (ou LLM_API_KEY) não configurada.');
    const started = Date.now();
    const base = (this.opts.baseUrl ?? 'https://api.anthropic.com').replace(/\/+$/, '');
    const temperature = req.temperature ?? this.opts.temperature;

    const body: Record<string, unknown> = {
      model: this.model,
      max_tokens: req.maxOutputTokens ?? this.opts.maxOutputTokens,
      system: req.system,
      messages: [{ role: 'user', content: req.user }],
      tools: [
        {
          name: req.schemaName,
          description: req.schemaDescription ?? 'Registra a resposta estruturada.',
          input_schema: req.jsonSchema,
        },
      ],
      tool_choice: { type: 'tool', name: req.schemaName },
    };
    if (temperature !== undefined) body.temperature = temperature;

    const res = await postJson<MessagesResponse>({
      url: `${base}/v1/messages`,
      headers: { 'x-api-key': this.opts.apiKey, 'anthropic-version': '2023-06-01' },
      body,
      timeoutMs: this.opts.timeoutMs,
    });

    if (res.stop_reason === 'max_tokens') {
      throw new LlmError('A resposta do modelo foi cortada (limite de tokens). Tente gerar menos perguntas por vez.');
    }
    const tool = res.content?.find((c) => c.type === 'tool_use') as { input: unknown } | undefined;
    if (!tool) throw new LlmError('O modelo não retornou a estrutura esperada.', true);

    return {
      data: tool.input,
      raw: JSON.stringify(tool.input),
      provider: this.provider,
      model: res.model ?? this.model,
      usage: { inputTokens: res.usage?.input_tokens ?? 0, outputTokens: res.usage?.output_tokens ?? 0 },
      latencyMs: Date.now() - started,
    };
  }
}
