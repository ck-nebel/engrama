import path from 'node:path';
import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { bloomLevelEnum, questionTypeEnum } from '../../db/schema.js';
import { badRequest, unprocessable } from '../../lib/errors.js';
import { currentUser } from '../../middleware/auth.js';
import { parseBody, parseId } from '../../middleware/validate.js';
import { createGenerationJob, suggestedQuestionCount } from '../generation/generation.service.js';
import { assertCanStudy } from '../research/control-group.js';
import { ACCEPTED_EXTENSIONS, extractText } from './extract.js';
import { createMaterial, deleteMaterial, getMaterialDetail, listMaterials, updateMaterial } from './materials.service.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.uploadMaxBytes, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(fixFilename(file.originalname)).toLowerCase();
    if ((ACCEPTED_EXTENSIONS as readonly string[]).includes(ext)) cb(null, true);
    else cb(unprocessable('Formato não suportado. Envie um arquivo PDF, DOCX, TXT ou MD.'));
  },
});

/** O busboy decodifica nomes de arquivo como latin1; corrige nomes com acentos. */
function fixFilename(name: string): string {
  const utf8 = Buffer.from(name, 'latin1').toString('utf8');
  return utf8.includes('�') ? name : utf8;
}

const createSchema = z.object({
  title: z.string().trim().min(1, 'Informe um título.').max(200),
  subject: z.string().trim().max(80).optional().nullable(),
  content: z.string().min(1, 'Informe o conteúdo.'),
  sourceType: z.enum(['text', 'pdf', 'docx', 'txt']).optional(),
  sourceFilename: z.string().max(255).optional().nullable(),
});

const updateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  subject: z.string().trim().max(80).optional().nullable(),
  content: z.string().min(1).optional(),
});

const generateSchema = z.object({
  count: z.number().int().min(1).max(100).optional(),
  bloomLevels: z.array(z.enum(bloomLevelEnum.enumValues)).max(6).optional(),
  types: z.array(z.enum(questionTypeEnum.enumValues)).max(3).optional(),
  difficulty: z.enum(['auto', 'easier', 'standard', 'harder']).optional(),
  focus: z.string().max(300).optional().nullable(),
});

const generationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.isTest ? 1000 : 30,
  keyGenerator: (req) => req.userId ?? ipKeyGenerator(req.ip ?? '0.0.0.0'),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Limite de gerações por hora atingido. Tente mais tarde.' } },
});

export const materialsRouter = Router();

materialsRouter.get('/', async (req, res) => {
  res.json({ items: await listMaterials(currentUser(req).id) });
});

materialsRouter.post('/', async (req, res) => {
  const input = parseBody(createSchema, req);
  const material = await createMaterial(currentUser(req).id, input);
  res.status(201).json({ material, suggestedQuestionCount: suggestedQuestionCount(material.wordCount) });
});

/** Extrai o texto de um arquivo para pré-visualização/edição antes de salvar. */
materialsRouter.post('/extract', upload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('Envie um arquivo no campo "file".');
  const filename = fixFilename(req.file.originalname);
  const result = await extractText(req.file.buffer, filename);
  res.json({ ...result, filename, suggestedQuestionCount: suggestedQuestionCount(result.wordCount) });
});

materialsRouter.get('/:id', async (req, res) => {
  const detail = await getMaterialDetail(currentUser(req).id, parseId(req.params.id));
  res.json({ ...detail, suggestedQuestionCount: suggestedQuestionCount(detail.material.wordCount) });
});

materialsRouter.patch('/:id', async (req, res) => {
  const input = parseBody(updateSchema, req);
  const material = await updateMaterial(currentUser(req).id, parseId(req.params.id), input);
  res.json({ material });
});

materialsRouter.delete('/:id', async (req, res) => {
  await deleteMaterial(currentUser(req).id, parseId(req.params.id));
  res.status(204).end();
});

materialsRouter.post('/:id/generate', generationLimiter, async (req, res) => {
  const input = parseBody(generateSchema, req);
  const user = currentUser(req);
  assertCanStudy(user);
  const job = await createGenerationJob(user.id, parseId(req.params.id), input);
  res.status(202).json({ job });
});
