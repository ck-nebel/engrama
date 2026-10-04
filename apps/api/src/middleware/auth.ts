/**
 * Autenticação por JWT em cookie httpOnly (ou cabeçalho Authorization: Bearer).
 * O usuário é recarregado do banco a cada requisição autenticada, para que
 * mudanças de papel (ex.: promoção a pesquisador) e exclusões tenham efeito
 * imediato.
 */
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { users, type Role, type User } from '../db/schema.js';
import { forbidden, unauthorized } from '../lib/errors.js';

export const AUTH_COOKIE = 'engrama_token';

declare module 'express-serve-static-core' {
  interface Request {
    userId?: string;
    user?: User;
  }
}

interface TokenPayload {
  sub: string;
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId } satisfies TokenPayload, env.jwtSecret, {
    expiresIn: `${env.jwtExpiresInDays}d`,
  });
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    maxAge: env.jwtExpiresInDays * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE, { httpOnly: true, sameSite: 'lax', secure: env.cookieSecure, path: '/' });
}

function readToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  const cookies = (req as Request & { cookies?: Record<string, string> }).cookies;
  return cookies?.[AUTH_COOKIE];
}

/** Lê o token, se houver, sem exigir autenticação. */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const token = readToken(req);
  if (token) {
    try {
      const payload = jwt.verify(token, env.jwtSecret) as TokenPayload;
      req.userId = payload.sub;
    } catch {
      // token inválido ou expirado: segue como anônimo
    }
  }
  next();
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (!req.userId) throw unauthorized();
  const [user] = await db.select().from(users).where(eq(users.id, req.userId)).limit(1);
  if (!user) throw unauthorized('Sua sessão expirou. Entre novamente.');
  req.user = user;
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };
}

/** Retorna o usuário autenticado (uso dentro de rotas protegidas por requireAuth). */
export function currentUser(req: Request): User {
  if (!req.user) throw unauthorized();
  return req.user;
}
