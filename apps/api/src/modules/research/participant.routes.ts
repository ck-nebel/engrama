/**
 * Rotas de pesquisa acessíveis a qualquer participante autenticado:
 * questionário SUS e testes de retenção atribuídos.
 */
import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { susResponses } from '../../db/schema.js';
import { currentUser } from '../../middleware/auth.js';
import { parseBody, parseId } from '../../middleware/validate.js';
import { listMyTests, startMyTest, submitMyTest } from './retention-tests.service.js';
import { SUS_ITEMS, susGrade, susScore } from './sus.js';

export const participantRouter = Router();

participantRouter.get('/sus', async (req, res) => {
  const [latest] = await db
    .select()
    .from(susResponses)
    .where(eq(susResponses.userId, currentUser(req).id))
    .orderBy(desc(susResponses.createdAt))
    .limit(1);
  res.json({
    items: SUS_ITEMS,
    latest: latest ? { score: latest.score, grade: susGrade(latest.score), createdAt: latest.createdAt } : null,
  });
});

participantRouter.post('/sus', async (req, res) => {
  const { answers, comment } = parseBody(
    z.object({
      answers: z.array(z.number().int().min(1).max(5)).length(10, 'Responda às 10 afirmações.'),
      comment: z.string().max(3000).nullable().optional(),
    }),
    req,
  );
  const score = susScore(answers);
  await db.insert(susResponses).values({ userId: currentUser(req).id, answers, score, comment: comment?.trim() || null });
  res.status(201).json({ score, grade: susGrade(score) });
});

participantRouter.get('/tests', async (req, res) => {
  res.json({ items: await listMyTests(currentUser(req)) });
});

participantRouter.post('/tests/:assignmentId/start', async (req, res) => {
  res.json(await startMyTest(currentUser(req), parseId(req.params.assignmentId)));
});

participantRouter.post('/tests/attempts/:attemptId/submit', async (req, res) => {
  const { answers } = parseBody(
    z.object({
      answers: z
        .array(
          z.object({
            itemId: z.uuid(),
            selectedOption: z.number().int().min(0).max(9).nullable().optional(),
            userAnswer: z.string().max(4000).nullable().optional(),
          }),
        )
        .max(100),
    }),
    req,
  );
  res.json(await submitMyTest(currentUser(req), parseId(req.params.attemptId), answers));
});
