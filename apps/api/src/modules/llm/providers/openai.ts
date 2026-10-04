/**
 * Provedor OpenAI (Chat Completions) — também usado para APIs compatíveis
 * com OpenAI (Ollama, LM Studio, OpenRouter, Groq etc.) via LLM_BASE_URL.
 *
 * Com a OpenAI oficial, usa Structured Outputs (json_schema estrito); com
 * APIs compatíveis, usa o modo JSON e descreve o schema no prompt.
 */
import { parseJsonLoose, schemaInstruction } from '../json.js';
import { postJson } from '../http.js';
import { LlmError, type JsonCompletionRequest, type JsonCompletionResult, type LlmClient } from '../types.js';

interface ChatCompletionResponse {
  model?: string;
  choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export interface OpenAiOptions {
  apiKey?: string;
  model: string;
  baseUrl?: string;
  compatible: boolean;
  timeoutMs: number;
  maxOutputTokens: number;
  temperature?: number;
}

export class OpenAiClient implements LlmClient {
  readonly provider: string;
  readonly model: string;

  constructor(private readonly opts: OpenAiOptions) {
    this.provider = opts.compatible ? 'openai-compatible' : 'openai';
    this.model = opts.model;
  }

  async completeJson(req: JsonCompletionRequest): Promise<JsonCompletionResult> {
    const started = Date.now();
    const base = (this.opts.baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
    const maxTokens = req.maxOutputTokens ?? this.opts.maxOutputTokens;
    const temperature = req.temperature ?? this.opts.temperature;

    const body: Record<string, unknown> = {
      model: this.model,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: this.opts.compatible ? req.user + schemaInstruction(req.jsonSchema) : req.user },
      ],
      response_format: this.opts.compatible
        ? { type: 'json_object' }
        : { type: 'json_schema', json_schema: { name: req.schemaName, strict: true, schema: req.jsonSchema } },
    };
    if (this.opts.compatible) body.max_tokens = maxTokens;
    else body.max_completion_tokens = maxTokens;
    if (temperature !== undefined) body.temperature = temperature;

    const headers: Record<string, string> = {};
    if (this.opts.apiKey) headers.authorization = `Bearer ${this.opts.apiKey}`;

    const res = await postJson<ChatCompletionResponse>({
      url: `${base}/chat/completions`,
      headers,
      body,
      timeoutMs: this.opts.timeoutMs,
    });

    const choice = res.choices?.[0];
    if (choice?.message?.refusal) throw new LlmError(`O modelo recusou a tarefa: ${choice.message.refusal}`);
    if (choice?.finish_reason === 'length') {
      throw new LlmError('A resposta do modelo foi cortada (limite de tokens). Tente gerar menos perguntas por vez.', false);
    }
    const raw = choice?.message?.content ?? '';
    if (!raw) throw new LlmError('O modelo retornou uma resposta vazia.', true);

    let data: unknown;
    try {
      data = parseJsonLoose(raw);
    } catch {
      throw new LlmError('O modelo não retornou um JSON válido.', true);
    }
    return {
      data,
      raw,
      provider: this.provider,
      model: res.model ?? this.model,
      usage: { inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: res.usage?.completion_tokens ?? 0 },
      latencyMs: Date.now() - started,
    };
  }
}
