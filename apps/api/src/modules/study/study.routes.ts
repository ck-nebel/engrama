import { Router } from 'express';
import { z } from 'zod';
import { currentUser } from '../../middleware/auth.js';
import { parseBody, parseId } from '../../middleware/validate.js';
import { assertCanStudy } from '../research/control-group.js';
import type { Quality } from '../srs/sm2.js';
import {
  answerCard,
  finishSession,
  getSessionQueue,
  getSessionSummary,
  getStudySummary,
  listRecentSessions,
  rateReview,
  startSession,
} from './study.service.js';

const startSchema = z.object({
  mode: z.enum(['scheduled', 'practice']).optional(),
  materialIds: z.array(z.uuid()).max(100).optional(),
  limit: z.number().int().min(1).max(500).optional(),
});

const answerSchema = z.object({
  cardId: z.uuid(),
  selectedOption: z.number().int().min(0).max(9).nullable().optional(),
  userAnswer: z.string().max(4000).nullable().optional(),
  gaveUp: z.boolean().optional(),
  responseTimeMs: z
    .number()
    .min(0)
    .max(24 * 60 * 60 * 1000)
    .nullable()
    .optional(),
  isRedrill: z.boolean().optional(),
});

const rateSchema = z.object({
  quality: z.number().int().min(0).max(5),
});

export const studyRouter = Router();

studyRouter.get('/summary', async (req, res) => {
  res.json(await getStudySummary(currentUser(req)));
});

studyRouter.get('/sessions', async (req, res) => {
  res.json({ items: await listRecentSessions(currentUser(req)) });
});

studyRouter.post('/sessions', async (req, res) => {
  const input = parseBody(startSchema, req);
  const user = currentUser(req);
  assertCanStudy(user);
  const result = await startSession(user, input);
  res.status(result.session ? 201 : 200).json(result);
});

studyRouter.get('/sessions/:id', async (req, res) => {
  res.json(await getSessionSummary(currentUser(req), parseId(req.params.id)));
});

studyRouter.get('/sessions/:id/queue', async (req, res) => {
  res.json(await getSessionQueue(currentUser(req), parseId(req.params.id)));
});

studyRouter.post('/sessions/:id/answers', async (req, res) => {
  const input = parseBody(answerSchema, req);
  const user = currentUser(req);
  assertCanStudy(user);
  res.status(201).json(await answerCard(user, parseId(req.params.id), input));
});

studyRouter.post('/sessions/:id/finish', async (req, res) => {
  res.json(await finishSession(currentUser(req), parseId(req.params.id)));
});

studyRouter.post('/reviews/:id/rate', async (req, res) => {
  const { quality } = parseBody(rateSchema, req);
  const user = currentUser(req);
  assertCanStudy(user);
  res.json(await rateReview(user, parseId(req.params.id), quality as Quality));
});
