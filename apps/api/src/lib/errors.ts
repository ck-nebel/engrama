export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code: string = 'error',
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, message, 'bad_request', details);
export const unauthorized = (message = 'Você precisa entrar para continuar.') => new HttpError(401, message, 'unauthorized');
export const forbidden = (message = 'Você não tem permissão para esta ação.') => new HttpError(403, message, 'forbidden');
export const notFound = (message = 'Recurso não encontrado.') => new HttpError(404, message, 'not_found');
export const conflict = (message: string) => new HttpError(409, message, 'conflict');
export const unprocessable = (message: string, details?: unknown) => new HttpError(422, message, 'unprocessable', details);
export const serviceUnavailable = (message: string) => new HttpError(503, message, 'unavailable');

/**
 * Código de erro do PostgreSQL (ex.: 23505 = valor duplicado em índice único).
 * O Drizzle embrulha o erro do driver em `cause`, por isso os dois níveis são verificados.
 */
export function pgErrorCode(err: unknown): string | undefined {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null | undefined;
  const code = typeof e?.code === 'string' ? e.code : e?.cause?.code;
  return typeof code === 'string' ? code : undefined;
}

export const isUniqueViolation = (err: unknown): boolean => pgErrorCode(err) === '23505';
