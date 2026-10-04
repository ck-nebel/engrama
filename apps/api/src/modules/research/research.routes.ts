import { Router } from 'express';
import { z } from 'zod';
import { bloomLevelEnum, questionTypeEnum, roleEnum, studyGroupEnum } from '../../db/schema.js';
import { badRequest } from '../../lib/errors.js';
import { currentUser, requireRole } from '../../middleware/auth.js';
import { parseBody, parseId } from '../../middleware/validate.js';
import {
  addTestItem,
  assignTest,
  createRetentionTest,
  deleteAssignment,
  deleteTest,
  deleteTestItem,
  getAttemptDetail,
  getTestDetail,
  listTests,
  overrideAnswer,
  setAssignmentPhase,
  updateTest,
  updateTestItem,
} from './retention-tests.service.js';
import {
  allMaterialsForTests,
  DATASETS,
  evaluationProgress,
  evaluationSummary,
  exportDataset,
  listParticipants,
  nextCardToEvaluate,
  researcherMaterials,
  researchOverview,
  setEvaluationPool,
  submitEvaluation,
  updateParticipant,
  type Dataset,
} from './research.service.js';

export const researchRouter = Router();

// ---------------------------------------------------------------------------
// Avaliação de perguntas: especialistas (evaluator) e pesquisadores
// ---------------------------------------------------------------------------

const rating = z.number().int().min(1).max(5);
const evaluationSchema = z.object({
  cardId: z.uuid(),
  relevance: rating,
  fidelity: rating,
  clarity: rating,
  difficultyAdequacy: rating,
  bloomAgrees: z.boolean(),
  suggestedBloom: z.enum(bloomLevelEnum.enumValues).nullable().optional(),
  comment: z.string().max(2000).nullable().optional(),
});

researchRouter.get('/evaluation/next', requireRole('evaluator', 'researcher'), async (req, res) => {
  res.json(await nextCardToEvaluate(currentUser(req)));
});

researchRouter.get('/evaluation/progress', requireRole('evaluator', 'researcher'), async (req, res) => {
  res.json(await evaluationProgress(currentUser(req)));
});

researchRouter.post('/evaluation', requireRole('evaluator', 'researcher'), async (req, res) => {
  const input = parseBody(evaluationSchema, req);
  res.status(201).json(await submitEvaluation(currentUser(req), input));
});

// ---------------------------------------------------------------------------
// Somente pesquisadores
// ---------------------------------------------------------------------------

researchRouter.use(requireRole('researcher'));

researchRouter.get('/overview', async (_req, res) => {
  res.json(await researchOverview());
});

researchRouter.get('/participants', async (_req, res) => {
  res.json({ items: await listParticipants() });
});

const participantUpdateSchema = z.object({
  studyGroup: z.enum(studyGroupEnum.enumValues).nullable().optional(),
  role: z.enum(roleEnum.enumValues).optional(),
});

researchRouter.patch('/participants/:id', async (req, res) => {
  const input = parseBody(participantUpdateSchema, req);
  const u = await updateParticipant(currentUser(req), parseId(req.params.id), input);
  res.json({ participant: { id: u.id, role: u.role, studyGroup: u.studyGroup } });
});

researchRouter.get('/evaluation/summary', async (_req, res) => {
  res.json(await evaluationSummary());
});

researchRouter.get('/materials', async (req, res) => {
  const [mine, all] = await Promise.all([researcherMaterials(currentUser(req)), allMaterialsForTests()]);
  res.json({ mine, all });
});

researchRouter.patch('/materials/:id/evaluation-pool', async (req, res) => {
  const { enabled } = parseBody(z.object({ enabled: z.boolean() }), req);
  res.json({ material: await setEvaluationPool(currentUser(req), parseId(req.params.id), enabled) });
});

researchRouter.get('/export/:dataset', async (req, res) => {
  const dataset = String(req.params.dataset).replace(/\.csv$/, '') as Dataset;
  if (!DATASETS.includes(dataset)) throw badRequest(`Conjunto inválido. Use: ${DATASETS.join(', ')}.`);
  const csv = await exportDataset(dataset);
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="engrama-${dataset}-${stamp}.csv"`);
  res.send(csv);
});

// Testes de retenção -----------------------------------------------------------

const createTestSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(2000).nullable().optional(),
    sourceText: z.string().max(200_000).optional(),
    materialId: z.uuid().optional(),
    count: z.number().int().min(4).max(40).optional(),
    types: z.array(z.enum(questionTypeEnum.enumValues)).max(3).optional(),
    bloomLevels: z.array(z.enum(bloomLevelEnum.enumValues)).max(6).optional(),
  })
  .refine((v) => v.sourceText || v.materialId, 'Informe o texto-base ou escolha um material.');

const itemFields = {
  question: z.string().min(1).max(2000),
  options: z.array(z.string().max(500)).max(5).nullable().optional(),
  correctOption: z.number().int().min(0).max(4).nullable().optional(),
  answer: z.string().max(2000).nullable().optional(),
  keyPoints: z.array(z.string().max(300)).max(5).nullable().optional(),
  bloomLevel: z.enum(bloomLevelEnum.enumValues).optional(),
  topic: z.string().max(120).nullable().optional(),
};

researchRouter.get('/tests', async (_req, res) => {
  res.json({ items: await listTests() });
});

researchRouter.post('/tests', async (req, res) => {
  const input = parseBody(createTestSchema, req);
  res.status(201).json({ test: await createRetentionTest(currentUser(req), input) });
});

researchRouter.get('/tests/:id', async (req, res) => {
  res.json(await getTestDetail(parseId(req.params.id)));
});

researchRouter.patch('/tests/:id', async (req, res) => {
  const input = parseBody(
    z.object({ title: z.string().min(1).max(200).optional(), description: z.string().max(2000).nullable().optional() }),
    req,
  );
  res.json({ test: await updateTest(parseId(req.params.id), input) });
});

researchRouter.delete('/tests/:id', async (req, res) => {
  await deleteTest(parseId(req.params.id));
  res.status(204).end();
});

researchRouter.post('/tests/:id/items', async (req, res) => {
  const input = parseBody(z.object({ type: z.enum(questionTypeEnum.enumValues), ...itemFields }), req);
  res.status(201).json({ item: await addTestItem(parseId(req.params.id), input) });
});

researchRouter.patch('/tests/:id/items/:itemId', async (req, res) => {
  const input = parseBody(z.object({ ...itemFields, question: itemFields.question.optional() }), req);
  res.json({ item: await updateTestItem(parseId(req.params.id), parseId(req.params.itemId), input) });
});

researchRouter.delete('/tests/:id/items/:itemId', async (req, res) => {
  await deleteTestItem(parseId(req.params.id), parseId(req.params.itemId));
  res.status(204).end();
});

researchRouter.post('/tests/:id/assignments', async (req, res) => {
  const { userIds } = parseBody(z.object({ userIds: z.array(z.uuid()).min(1).max(200) }), req);
  res.status(201).json(await assignTest(parseId(req.params.id), userIds));
});

researchRouter.patch('/assignments/:id', async (req, res) => {
  const { openPhase } = parseBody(z.object({ openPhase: z.enum(['closed', 'pre', 'post']) }), req);
  res.json({ assignment: await setAssignmentPhase(parseId(req.params.id), openPhase) });
});

researchRouter.delete('/assignments/:id', async (req, res) => {
  await deleteAssignment(parseId(req.params.id));
  res.status(204).end();
});

researchRouter.get('/attempts/:id', async (req, res) => {
  res.json(await getAttemptDetail(parseId(req.params.id)));
});

researchRouter.patch('/test-answers/:id', async (req, res) => {
  const { score } = parseBody(z.object({ score: z.number().min(0).max(1) }), req);
  res.json(await overrideAnswer(currentUser(req), parseId(req.params.id), score));
});
