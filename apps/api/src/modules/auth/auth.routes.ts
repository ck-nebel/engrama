import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { clearAuthCookie, currentUser, requireAuth, setAuthCookie, signToken } from '../../middleware/auth.js';
import { courseModalityEnum } from '../../db/schema.js';
import { parseBody } from '../../middleware/validate.js';
import { toPublicUser } from '../users/user.dto.js';
import { authenticateUser, registerUser } from './auth.service.js';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome.').max(120),
  email: z.email('E-mail inválido.').max(254),
  password: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres.').max(128),
  consent: z.boolean(),
  inviteCode: z.string().max(100).optional(),
  timezone: z.string().max(64).optional(),
  /** Opcional: usada como moderadora na avaliação (presencial × EAD). */
  courseModality: z.enum(courseModalityEnum.enumValues).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(128),
});

// Conta só as tentativas que falharam: numa aula em laboratório, todos os participantes saem
// pelo mesmo IP, e cadastros/logins bem-sucedidos não devem bloquear os colegas.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 1000 : 30,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' } },
});

export const authRouter = Router();

authRouter.get('/config', (_req, res) => {
  res.json({ registrationOpen: env.registrationOpen, inviteRequired: Boolean(env.inviteCode) });
});

authRouter.post('/register', authLimiter, async (req, res) => {
  const input = parseBody(registerSchema, req);
  const user = await registerUser(input);
  setAuthCookie(res, signToken(user.id));
  res.status(201).json({ user: toPublicUser(user) });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const { email, password } = parseBody(loginSchema, req);
  const user = await authenticateUser(email, password);
  setAuthCookie(res, signToken(user.id));
  res.json({ user: toPublicUser(user) });
});

authRouter.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.status(204).end();
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: toPublicUser(currentUser(req)) });
});
