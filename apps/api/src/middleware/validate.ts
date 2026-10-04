import type { Request } from 'express';
import { z } from 'zod';
import { badRequest } from '../lib/errors.js';

function issuesToDetails(error: z.ZodError) {
  return error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
}

export function parseBody<T extends z.ZodType>(schema: T, req: Request): z.infer<T> {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const first = result.error.issues[0];
    throw badRequest(
      first ? `${first.path.join('.') || 'corpo'}: ${first.message}` : 'Dados inválidos.',
      issuesToDetails(result.error),
    );
  }
  return result.data;
}

export function parseQuery<T extends z.ZodType>(schema: T, req: Request): z.infer<T> {
  const result = schema.safeParse(req.query ?? {});
  if (!result.success) throw badRequest('Parâmetros inválidos.', issuesToDetails(result.error));
  return result.data;
}

export const uuidParam = z.uuid({ error: 'Identificador inválido.' });

export function parseId(value: unknown): string {
  const r = uuidParam.safeParse(value);
  if (!r.success) throw badRequest('Identificador inválido.');
  return r.data;
}
