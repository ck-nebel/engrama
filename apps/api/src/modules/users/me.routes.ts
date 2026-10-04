import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { cards, courseModalityEnum, materials, reviews, studySessions, susResponses, users } from '../../db/schema.js';
import { badRequest } from '../../lib/errors.js';
import { isValidTimezone } from '../../lib/time.js';
import { clearAuthCookie, currentUser } from '../../middleware/auth.js';
import { parseBody } from '../../middleware/validate.js';
import { hashPassword, verifyPassword } from '../auth/auth.service.js';
import { exportGroupData, leaveAllGroups } from '../groups/groups.service.js';
import { toPublicUser } from './user.dto.js';

const updateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  timezone: z.string().max(64).refine(isValidTimezone, 'Fuso horário inválido.').optional(),
  dayStartHour: z.number().int().min(0).max(12).optional(),
  newCardsPerDay: z.number().int().min(0).max(500).optional(),
  maxReviewsPerDay: z.number().int().min(10).max(2000).optional(),
  hideOptionsFirst: z.boolean().optional(),
  /** null = prefiro não informar. */
  courseModality: z.enum(courseModalityEnum.enumValues).nullable().optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'A nova senha deve ter pelo menos 8 caracteres.').max(128),
});

const deleteSchema = z.object({ password: z.string().min(1) });

export const meRouter = Router();

meRouter.patch('/', async (req, res) => {
  const user = currentUser(req);
  const input = parseBody(updateSchema, req);
  const [updated] = await db.update(users).set(input).where(eq(users.id, user.id)).returning();
  res.json({ user: toPublicUser(updated!) });
});

meRouter.post('/password', async (req, res) => {
  const user = currentUser(req);
  const { currentPassword, newPassword } = parseBody(passwordSchema, req);
  if (!(await verifyPassword(currentPassword, user.passwordHash))) throw badRequest('A senha atual está incorreta.');
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(newPassword) })
    .where(eq(users.id, user.id));
  res.status(204).end();
});

/** Portabilidade de dados (LGPD, art. 18, V): exporta tudo o que pertence ao usuário. */
meRouter.get('/export', async (req, res) => {
  const user = currentUser(req);
  const [m, c, r, s, sus, groups] = await Promise.all([
    db.select().from(materials).where(eq(materials.userId, user.id)),
    db.select().from(cards).where(eq(cards.userId, user.id)),
    db.select().from(reviews).where(eq(reviews.userId, user.id)),
    db.select().from(studySessions).where(eq(studySessions.userId, user.id)),
    db.select().from(susResponses).where(eq(susResponses.userId, user.id)),
    exportGroupData(user.id),
  ]);
  res.setHeader('Content-Disposition', 'attachment; filename="meus-dados-engrama.json"');
  res.json({
    exportedAt: new Date().toISOString(),
    user: toPublicUser(user),
    materials: m,
    cards: c,
    reviews: r,
    studySessions: s,
    susResponses: sus,
    ...groups,
  });
});

/** Exclusão da conta e de todos os dados (LGPD, art. 18, VI). */
meRouter.delete('/', async (req, res) => {
  const user = currentUser(req);
  const { password } = parseBody(deleteSchema, req);
  if (!(await verifyPassword(password, user.passwordHash))) throw badRequest('Senha incorreta.');
  await db.transaction(async (tx) => {
    // Antes de apagar a conta: os grupos de que a pessoa era responsável passam ao membro mais antigo.
    await leaveAllGroups(tx, user.id);
    await tx.delete(users).where(eq(users.id, user.id));
  });
  clearAuthCookie(res);
  res.status(204).end();
});
