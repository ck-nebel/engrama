/**
 * Provedor Google Gemini — generateContent com saída em JSON.
 */
import { parseJsonLoose, schemaInstruction } from '../json.js';
import { postJson } from '../http.js';
import { LlmError, type JsonCompletionRequest, type JsonCompletionResult, type LlmClient } from '../types.js';

interface GenerateContentResponse {
  modelVersion?: string;
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  promptFeedback?: { blockReason?: string };
}

export interface GeminiOptions {
  apiKey?: string;
  model: string;
  baseUrl?: string;
  timeoutMs: number;
  maxOutputTokens: number;
  temperature?: number;
}

export class GeminiClient implements LlmClient {
  readonly provider = 'gemini';
  readonly model: string;

  constructor(private readonly opts: GeminiOptions) {
    this.model = opts.model;
  }

  async completeJson(req: JsonCompletionRequest): Promise<JsonCompletionResult> {
    if (!this.opts.apiKey) throw new LlmError('GEMINI_API_KEY (ou LLM_API_KEY) não configurada.');
    const started = Date.now();
    const base = (this.opts.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
    const temperature = req.temperature ?? this.opts.temperature;

    const generationConfig: Record<string, unknown> = {
      responseMimeType: 'application/json',
      maxOutputTokens: req.maxOutputTokens ?? this.opts.maxOutputTokens,
    };
    if (temperature !== undefined) generationConfig.temperature = temperature;

    const res = await postJson<GenerateContentResponse>({
      url: `${base}/models/${encodeURIComponent(this.model)}:generateContent`,
      headers: { 'x-goog-api-key': this.opts.apiKey },
      body: {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: 'user', parts: [{ text: req.user + schemaInstruction(req.jsonSchema) }] }],
        generationConfig,
      },
      timeoutMs: this.opts.timeoutMs,
    });

    if (res.promptFeedback?.blockReason) {
      throw new LlmError(`O conteúdo foi bloqueado pelo provedor (${res.promptFeedback.blockReason}).`);
    }
    const candidate = res.candidates?.[0];
    if (candidate?.finishReason === 'MAX_TOKENS') {
      throw new LlmError('A resposta do modelo foi cortada (limite de tokens). Tente gerar menos perguntas por vez.');
    }
    const raw = (candidate?.content?.parts ?? []).map((p) => p.text ?? '').join('');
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
      model: res.modelVersion ?? this.model,
      usage: {
        inputTokens: res.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: res.usageMetadata?.candidatesTokenCount ?? 0,
      },
      latencyMs: Date.now() - started,
    };
  }
}
