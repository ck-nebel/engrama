import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { currentUser } from '../../middleware/auth.js';
import { parseBody, parseId } from '../../middleware/validate.js';
import { assertCanStudy } from '../research/control-group.js';
import {
  createGroup,
  deleteGroup,
  getGroupDetail,
  importSharedMaterial,
  joinGroupByCode,
  leaveGroup,
  listGroups,
  regenerateInviteCode,
  removeMember,
  shareMaterial,
  unshareMaterial,
  updateGroup,
} from './groups.service.js';

export const GROUPS_CONTROL_GROUP_MESSAGE =
  'Durante a pesquisa, os grupos de estudo ficam indisponíveis para o grupo de controle, que estuda com os métodos habituais.';

const name = z
  .string()
  .trim()
  .min(3, 'O nome do grupo deve ter pelo menos 3 caracteres.')
  .max(80, 'O nome do grupo deve ter no máximo 80 caracteres.');
const description = z.string().trim().max(300, 'A descrição deve ter no máximo 300 caracteres.').nullable().optional();
const weeklyGoalDays = z
  .number()
  .int()
  .min(1, 'A meta deve ser de 1 a 7 dias por semana.')
  .max(7, 'A meta deve ser de 1 a 7 dias por semana.');

const createSchema = z.object({ name, description, weeklyGoalDays: weeklyGoalDays.optional() });
const updateSchema = z.object({ name: name.optional(), description, weeklyGoalDays: weeklyGoalDays.optional() });
const joinSchema = z.object({ code: z.string().trim().min(1, 'Informe o código de convite.').max(32) });
const shareSchema = z.object({ materialId: z.uuid({ error: 'Escolha um dos seus materiais.' }) });

// Conta só as tentativas que falharam: dificulta adivinhar códigos de convite por tentativa e erro.
const joinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 1000 : 20,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => req.userId ?? ipKeyGenerator(req.ip ?? '0.0.0.0'),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: { code: 'rate_limited', message: 'Muitas tentativas com códigos inválidos. Aguarde alguns minutos e tente de novo.' },
  },
});

export const groupsRouter = Router();

// Grupo de controle da pesquisa: os grupos de estudo seriam uma intervenção a mais.
groupsRouter.use((req, _res, next) => {
  assertCanStudy(currentUser(req), GROUPS_CONTROL_GROUP_MESSAGE);
  next();
});

groupsRouter.get('/', async (req, res) => {
  res.json({ items: await listGroups(currentUser(req)) });
});

groupsRouter.post('/', async (req, res) => {
  const input = parseBody(createSchema, req);
  res.status(201).json({ group: await createGroup(currentUser(req), input) });
});

groupsRouter.post('/join', joinLimiter, async (req, res) => {
  const { code } = parseBody(joinSchema, req);
  res.json({ group: await joinGroupByCode(currentUser(req), code) });
});

groupsRouter.get('/:id', async (req, res) => {
  res.json(await getGroupDetail(currentUser(req), parseId(req.params.id)));
});

groupsRouter.patch('/:id', async (req, res) => {
  const input = parseBody(updateSchema, req);
  res.json({ group: await updateGroup(currentUser(req), parseId(req.params.id), input) });
});

groupsRouter.delete('/:id', async (req, res) => {
  await deleteGroup(currentUser(req), parseId(req.params.id));
  res.status(204).end();
});

groupsRouter.post('/:id/invite-code', async (req, res) => {
  res.json({ group: await regenerateInviteCode(currentUser(req), parseId(req.params.id)) });
});

groupsRouter.post('/:id/leave', async (req, res) => {
  await leaveGroup(currentUser(req), parseId(req.params.id));
  res.status(204).end();
});

groupsRouter.delete('/:id/members/:userId', async (req, res) => {
  await removeMember(currentUser(req), parseId(req.params.id), parseId(req.params.userId));
  res.status(204).end();
});

groupsRouter.post('/:id/materials', async (req, res) => {
  const { materialId } = parseBody(shareSchema, req);
  res.status(201).json({ share: await shareMaterial(currentUser(req), parseId(req.params.id), materialId) });
});

groupsRouter.delete('/:id/materials/:shareId', async (req, res) => {
  await unshareMaterial(currentUser(req), parseId(req.params.id), parseId(req.params.shareId));
  res.status(204).end();
});

groupsRouter.post('/:id/materials/:shareId/import', async (req, res) => {
  const result = await importSharedMaterial(currentUser(req), parseId(req.params.id), parseId(req.params.shareId));
  res.status(result.alreadyImported ? 200 : 201).json(result);
});
