import { Router } from 'express';
import { currentUser } from '../../middleware/auth.js';
import { parseId } from '../../middleware/validate.js';
import { llmStatus } from '../llm/index.js';
import { BLOOM_INFO, BLOOM_LEVELS, DEFAULT_BLOOM_LEVELS, QUESTION_TYPE_LABELS, QUESTION_TYPES } from './bloom.js';
import { getJob } from './generation.service.js';
import { PROMPT_VERSION } from './prompts.js';

export const generationRouter = Router();

generationRouter.get('/generation-jobs/:id', async (req, res) => {
  res.json({ job: await getJob(currentUser(req).id, parseId(req.params.id)) });
});

/** Informações para o front-end montar o formulário de geração. */
generationRouter.get('/generation/options', (_req, res) => {
  res.json({
    llm: llmStatus(),
    promptVersion: PROMPT_VERSION,
    bloomLevels: BLOOM_LEVELS.map((id) => ({ id, ...BLOOM_INFO[id], default: DEFAULT_BLOOM_LEVELS.includes(id) })),
    types: QUESTION_TYPES.map((id) => ({ id, label: QUESTION_TYPE_LABELS[id] })),
  });
});
