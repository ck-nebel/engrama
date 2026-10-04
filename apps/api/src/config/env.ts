/**
 * Configuração da aplicação, lida de variáveis de ambiente e validada com Zod.
 *
 * O arquivo `.env` é procurado na pasta da API e na raiz do repositório.
 * Variáveis já definidas no ambiente têm precedência sobre o arquivo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const candidates = [path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), '../../.env')];
for (const file of candidates) {
  if (fs.existsSync(file)) {
    process.loadEnvFile(file);
    break;
  }
}

const bool = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? fallback : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const csv = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

const optionalNumber = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : Number(v)))
  .pipe(z.number().finite().optional());

/** Variáveis deixadas em branco (ex.: no painel da hospedagem) valem como não definidas. */
const blankAsUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const schema = z.object({
  NODE_ENV: z.preprocess(blankAsUndefined, z.enum(['development', 'test', 'production']).default('development')),
  PORT: z.coerce.number().int().positive().default(3333),
  DATABASE_URL: z.string().min(1).default('postgres://engrama:engrama@localhost:5432/engrama'),
  JWT_SECRET: z.string().optional(),
  JWT_EXPIRES_IN_DAYS: z.coerce.number().int().positive().default(14),
  COOKIE_SECURE: z.string().optional(),
  // Sem valor: usa o endereço público do Render (RENDER_EXTERNAL_URL), se houver.
  CLIENT_ORIGIN: z.string().optional(),
  WEB_DIST_DIR: z.string().optional(),
  LOG_LEVEL: z.preprocess(blankAsUndefined, z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional()),

  // Integração com LLM
  LLM_PROVIDER: z.preprocess(
    blankAsUndefined,
    z.enum(['demo', 'openai', 'anthropic', 'gemini', 'openai-compatible']).default('demo'),
  ),
  LLM_MODEL: z.string().optional(),
  LLM_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  LLM_BASE_URL: z.string().optional(),
  LLM_TEMPERATURE: optionalNumber,
  LLM_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(8000),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  LLM_GRADING: z.preprocess(blankAsUndefined, z.enum(['llm', 'heuristic']).default('llm')),

  // Cadastro e pesquisa
  RESEARCHER_EMAILS: csv,
  REGISTRATION_OPEN: bool(true),
  INVITE_CODE: z.string().optional(),

  // Limites
  UPLOAD_MAX_MB: z.coerce.number().positive().default(10),
  MATERIAL_MAX_CHARS: z.coerce.number().int().positive().default(150_000),
  GENERATION_MAX_QUESTIONS: z.coerce.number().int().positive().default(40),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Configuração inválida:', z.prettifyError(parsed.error));
  process.exit(1);
}
const raw = parsed.data;

if (raw.NODE_ENV === 'production' && (!raw.JWT_SECRET || raw.JWT_SECRET.length < 32)) {
  // eslint-disable-next-line no-console
  console.error('JWT_SECRET é obrigatório em produção e deve ter pelo menos 32 caracteres.');
  process.exit(1);
}

const DEFAULT_MODELS: Record<string, string> = {
  openai: 'gpt-5.4-mini',
  anthropic: 'claude-sonnet-5',
  gemini: 'gemini-flash-latest',
  'openai-compatible': 'llama3.1',
  demo: 'heuristico-local',
};

function resolveApiKey(): string | undefined {
  if (raw.LLM_API_KEY) return raw.LLM_API_KEY;
  switch (raw.LLM_PROVIDER) {
    case 'openai':
      return raw.OPENAI_API_KEY;
    case 'anthropic':
      return raw.ANTHROPIC_API_KEY;
    case 'gemini':
      return raw.GEMINI_API_KEY;
    default:
      return undefined;
  }
}

export const env = {
  nodeEnv: raw.NODE_ENV,
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  port: raw.PORT,
  databaseUrl: raw.DATABASE_URL,
  jwtSecret: raw.JWT_SECRET ?? 'dev-secret-nao-use-em-producao-0123456789',
  jwtExpiresInDays: raw.JWT_EXPIRES_IN_DAYS,
  cookieSecure: raw.COOKIE_SECURE ? raw.COOKIE_SECURE === 'true' : raw.NODE_ENV === 'production',
  clientOrigin: raw.CLIENT_ORIGIN || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173',
  webDistDir: raw.WEB_DIST_DIR,
  logLevel: raw.LOG_LEVEL ?? (raw.NODE_ENV === 'test' ? 'silent' : 'info'),
  llm: {
    provider: raw.LLM_PROVIDER,
    model: raw.LLM_MODEL || DEFAULT_MODELS[raw.LLM_PROVIDER],
    apiKey: resolveApiKey(),
    baseUrl: raw.LLM_BASE_URL,
    temperature: raw.LLM_TEMPERATURE,
    maxOutputTokens: raw.LLM_MAX_OUTPUT_TOKENS,
    timeoutMs: raw.LLM_TIMEOUT_MS,
    grading: raw.LLM_GRADING,
  },
  researcherEmails: raw.RESEARCHER_EMAILS,
  registrationOpen: raw.REGISTRATION_OPEN,
  inviteCode: raw.INVITE_CODE || undefined,
  uploadMaxBytes: Math.round(raw.UPLOAD_MAX_MB * 1024 * 1024),
  materialMaxChars: raw.MATERIAL_MAX_CHARS,
  generationMaxQuestions: raw.GENERATION_MAX_QUESTIONS,
} as const;

export type Env = typeof env;
