import { afterEach, describe, expect, it, vi } from 'vitest';
import { heuristicGrade } from '../../src/modules/grading/grading.service.js';
import { parseJsonLoose } from '../../src/modules/llm/json.js';
import { AnthropicClient } from '../../src/modules/llm/providers/anthropic.js';
import { GeminiClient } from '../../src/modules/llm/providers/gemini.js';
import { OpenAiClient } from '../../src/modules/llm/providers/openai.js';
import { LlmError } from '../../src/modules/llm/types.js';

const req = {
  system: 'sistema',
  user: 'usuário',
  schemaName: 'registrar',
  jsonSchema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false },
};

function mockFetch(...responses: { status?: number; body: unknown }[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  let i = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const r = responses[Math.min(i++, responses.length - 1)]!;
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('provedores de LLM', () => {
  it('OpenAI: usa Structured Outputs estrito e max_completion_tokens', async () => {
    const calls = mockFetch({
      body: {
        model: 'gpt-x',
        choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 3 },
      },
    });
    const c = new OpenAiClient({ apiKey: 'k', model: 'gpt-x', compatible: false, timeoutMs: 5000, maxOutputTokens: 100 });
    const r = await c.completeJson(req);
    expect(r.data).toEqual({ ok: true });
    expect(r.usage).toEqual({ inputTokens: 10, outputTokens: 3 });
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(calls[0]!.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(body.response_format.type).toBe('json_schema');
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.max_completion_tokens).toBe(100);
    expect(body).not.toHaveProperty('temperature');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer k');
  });

  it('compatível com OpenAI: modo JSON, base URL própria e schema no prompt', async () => {
    const calls = mockFetch({ body: { choices: [{ message: { content: '```json\n{"ok": true,}\n```' } }] } });
    const c = new OpenAiClient({
      model: 'llama',
      compatible: true,
      baseUrl: 'http://localhost:11434/v1/',
      timeoutMs: 5000,
      maxOutputTokens: 50,
      temperature: 0.2,
    });
    const r = await c.completeJson(req);
    expect(r.data).toEqual({ ok: true });
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(calls[0]!.url).toBe('http://localhost:11434/v1/chat/completions');
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.max_tokens).toBe(50);
    expect(body.temperature).toBe(0.2);
    expect(body.messages[1].content).toContain('JSON Schema');
  });

  it('Anthropic: força o uso da ferramenta e lê o input estruturado', async () => {
    const calls = mockFetch({
      body: {
        model: 'claude-x',
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', name: 'registrar', input: { ok: true } }],
        usage: { input_tokens: 7, output_tokens: 2 },
      },
    });
    const c = new AnthropicClient({ apiKey: 'k', model: 'claude-x', timeoutMs: 5000, maxOutputTokens: 100 });
    const r = await c.completeJson(req);
    expect(r.data).toEqual({ ok: true });
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(calls[0]!.url).toBe('https://api.anthropic.com/v1/messages');
    expect(body.tool_choice).toEqual({ type: 'tool', name: 'registrar' });
    expect(body.tools[0].input_schema).toEqual(req.jsonSchema);
    expect((calls[0]!.init.headers as Record<string, string>)['anthropic-version']).toBe('2023-06-01');
  });

  it('Gemini: pede JSON e soma o texto das partes', async () => {
    const calls = mockFetch({
      body: {
        candidates: [{ content: { parts: [{ text: '{"ok":' }, { text: 'true}' }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 1 },
      },
    });
    const c = new GeminiClient({ apiKey: 'k', model: 'gemini-flash-latest', timeoutMs: 5000, maxOutputTokens: 100 });
    const r = await c.completeJson(req);
    expect(r.data).toEqual({ ok: true });
    expect(calls[0]!.url).toContain('/models/gemini-flash-latest:generateContent');
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.generationConfig.responseMimeType).toBe('application/json');
  });

  it('erros de autenticação não são repetidos e viram LlmError', async () => {
    const calls = mockFetch({ status: 401, body: { error: { message: 'Invalid API key' } } });
    const c = new OpenAiClient({ apiKey: 'k', model: 'gpt-x', compatible: false, timeoutMs: 5000, maxOutputTokens: 100 });
    const err = await c.completeJson(req).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.status).toBe(401);
    expect(err.message).toContain('Invalid API key');
    expect(calls).toHaveLength(1);
  });

  it('erro 429 é repetido e depois tem sucesso', async () => {
    const calls = mockFetch(
      { status: 429, body: { error: { message: 'rate limit' } } },
      { body: { choices: [{ message: { content: '{"ok":true}' } }] } },
    );
    const c = new OpenAiClient({ apiKey: 'k', model: 'gpt-x', compatible: false, timeoutMs: 5000, maxOutputTokens: 100 });
    const r = await c.completeJson(req);
    expect(r.data).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it('resposta cortada por limite de tokens gera erro claro', async () => {
    mockFetch({ body: { choices: [{ message: { content: '{"ok":' }, finish_reason: 'length' }] } });
    const c = new OpenAiClient({ apiKey: 'k', model: 'gpt-x', compatible: false, timeoutMs: 5000, maxOutputTokens: 100 });
    await expect(c.completeJson(req)).rejects.toThrow(/limite de tokens/);
  });

  it('parseJsonLoose tolera cercas e texto ao redor', () => {
    expect(parseJsonLoose('Aqui está:\n```json\n{"a": [1, 2,]}\n```')).toEqual({ a: [1, 2] });
  });
});

describe('correção heurística de respostas abertas', () => {
  const base = {
    question: 'O que é o efeito de teste?',
    expectedAnswer: 'Tentar lembrar uma informação produz mais aprendizagem de longo prazo do que estudá-la de novo.',
    keyPoints: ['tentar lembrar produz mais aprendizagem', 'comparado a reestudar'],
  };

  it('resposta equivalente é considerada correta', () => {
    const r = heuristicGrade({
      ...base,
      userAnswer: 'Tentar lembrar a informação produz mais aprendizagem do que reestudar/estudar de novo',
    });
    expect(r.verdict).toBe('correct');
    expect(r.score).toBeGreaterThanOrEqual(0.75);
  });

  it('resposta incompleta é parcial e aponta o que faltou', () => {
    const r = heuristicGrade({ ...base, userAnswer: 'É quando tentar lembrar produz aprendizagem' });
    expect(['partial', 'correct']).toContain(r.verdict);
    const w = heuristicGrade({ ...base, userAnswer: 'fotossíntese nas folhas' });
    expect(w.verdict).toBe('incorrect');
    expect(w.missingPoints.length).toBeGreaterThan(0);
  });

  it('resposta em branco vale zero', () => {
    expect(heuristicGrade({ ...base, userAnswer: '   ' }).score).toBe(0);
  });
});
