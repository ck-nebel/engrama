import { Router } from 'express';
import { z } from 'zod';
import { bloomLevelEnum, cardStatusEnum, questionTypeEnum } from '../../db/schema.js';
import { currentUser } from '../../middleware/auth.js';
import { parseBody, parseId, parseQuery } from '../../middleware/validate.js';
import {
  bulkAction,
  createManualCard,
  deleteCard,
  flagCard,
  getCardDetail,
  listCards,
  resetCard,
  unflagCard,
  updateCard,
} from './cards.service.js';

const listSchema = z.object({
  materialId: z.uuid().optional(),
  status: z.enum(cardStatusEnum.enumValues).optional(),
  type: z.enum(questionTypeEnum.enumValues).optional(),
  bloomLevel: z.enum(bloomLevelEnum.enumValues).optional(),
  flagged: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  state: z.enum(['new', 'review', 'due']).optional(),
  q: z.string().max(200).optional(),
  sort: z.enum(['created', 'due', 'difficulty', 'topic']).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

const contentFields = {
  question: z.string().min(1).max(2000),
  options: z.array(z.string().max(500)).max(5).nullable().optional(),
  correctOption: z.number().int().min(0).max(4).nullable().optional(),
  answer: z.string().max(2000).nullable().optional(),
  keyPoints: z.array(z.string().max(300)).max(5).nullable().optional(),
  explanation: z.string().max(3000).nullable().optional(),
  topic: z.string().max(120).nullable().optional(),
  bloomLevel: z.enum(bloomLevelEnum.enumValues).optional(),
  difficulty: z.number().int().min(1).max(5).optional(),
};

const createSchema = z.object({
  materialId: z.uuid(),
  type: z.enum(questionTypeEnum.enumValues),
  ...contentFields,
});

const updateSchema = z.object({
  ...contentFields,
  question: contentFields.question.optional(),
  status: z.enum(cardStatusEnum.enumValues).optional(),
});

const flagSchema = z.object({
  reason: z.string().max(500).nullable().optional(),
  suspend: z.boolean().optional(),
});

const bulkSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(500),
  action: z.enum(['suspend', 'activate', 'delete']),
});

export const cardsRouter = Router();

cardsRouter.get('/', async (req, res) => {
  const filters = parseQuery(listSchema, req);
  res.json(await listCards(currentUser(req).id, filters));
});

cardsRouter.post('/', async (req, res) => {
  const input = parseBody(createSchema, req);
  res.status(201).json({ card: await createManualCard(currentUser(req).id, input) });
});

cardsRouter.post('/bulk', async (req, res) => {
  const { ids, action } = parseBody(bulkSchema, req);
  res.json({ affected: await bulkAction(currentUser(req).id, ids, action) });
});

cardsRouter.get('/:id', async (req, res) => {
  res.json(await getCardDetail(currentUser(req).id, parseId(req.params.id)));
});

cardsRouter.patch('/:id', async (req, res) => {
  const input = parseBody(updateSchema, req);
  res.json({ card: await updateCard(currentUser(req).id, parseId(req.params.id), input) });
});

cardsRouter.post('/:id/flag', async (req, res) => {
  const { reason, suspend } = parseBody(flagSchema, req);
  res.json({ card: await flagCard(currentUser(req).id, parseId(req.params.id), reason ?? null, suspend ?? false) });
});

cardsRouter.post('/:id/unflag', async (req, res) => {
  res.json({ card: await unflagCard(currentUser(req).id, parseId(req.params.id)) });
});

cardsRouter.post('/:id/reset', async (req, res) => {
  res.json({ card: await resetCard(currentUser(req).id, parseId(req.params.id)) });
});

cardsRouter.delete('/:id', async (req, res) => {
  await deleteCard(currentUser(req).id, parseId(req.params.id));
  res.status(204).end();
});
