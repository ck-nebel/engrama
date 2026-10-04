import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { HttpError, pgErrorCode } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: { code: 'bad_request', message: 'Dados inválidos.', details: err.issues } });
    return;
  }
  if (err instanceof multer.MulterError) {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    res.status(tooLarge ? 413 : 400).json({
      error: {
        code: tooLarge ? 'payload_too_large' : 'bad_request',
        message: tooLarge ? 'O arquivo é grande demais.' : `Falha no envio do arquivo: ${err.message}`,
      },
    });
    return;
  }
  const e = err as { type?: string; status?: number };
  if (e?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'payload_too_large', message: 'O conteúdo enviado é grande demais.' } });
    return;
  }
  if (e?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'bad_request', message: 'JSON inválido.' } });
    return;
  }
  const pgCode = pgErrorCode(err);
  if (pgCode === '23505') {
    res.status(409).json({ error: { code: 'conflict', message: 'Registro duplicado.' } });
    return;
  }
  if (pgCode === '22P02') {
    res.status(400).json({ error: { code: 'bad_request', message: 'Valor inválido.' } });
    return;
  }
  // Erros HTTP de bibliotecas (ex.: arquivo estático inexistente → 404).
  if (typeof e?.status === 'number' && e.status >= 400 && e.status < 500) {
    const notFound = e.status === 404;
    res.status(e.status).json({
      error: {
        code: notFound ? 'not_found' : 'bad_request',
        message: notFound ? 'Recurso não encontrado.' : 'Requisição inválida.',
      },
    });
    return;
  }

  logger.error({ err, path: req.path }, 'Erro não tratado');
  res.status(500).json({ error: { code: 'internal', message: 'Erro interno do servidor.' } });
}
