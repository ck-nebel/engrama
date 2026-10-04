/**
 * Extração de texto de arquivos enviados pelo estudante (PDF, DOCX, TXT/MD),
 * reduzindo o atrito na entrada de materiais.
 */
import path from 'node:path';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import type { SourceType } from '../../db/schema.js';
import { unprocessable } from '../../lib/errors.js';
import { cleanExtractedText, countWords } from '../../lib/text.js';

export const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md'] as const;

export interface ExtractedText {
  text: string;
  sourceType: SourceType;
  wordCount: number;
  suggestedTitle: string;
}

function titleFromFilename(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  const t = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Material sem título';
}

export async function extractText(buffer: Buffer, filename: string): Promise<ExtractedText> {
  const ext = path.extname(filename).toLowerCase();
  let raw: string;
  let sourceType: SourceType;

  try {
    if (ext === '.pdf') {
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      try {
        const result = await parser.getText();
        raw = result.text;
      } finally {
        await parser.destroy();
      }
      sourceType = 'pdf';
    } else if (ext === '.docx') {
      const result = await mammoth.extractRawText({ buffer });
      raw = result.value;
      sourceType = 'docx';
    } else if (ext === '.txt' || ext === '.md') {
      raw = buffer.toString('utf8');
      sourceType = 'txt';
    } else {
      throw unprocessable('Formato não suportado. Envie um arquivo PDF, DOCX, TXT ou MD.');
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'HttpError') throw err;
    throw unprocessable('Não foi possível ler o arquivo. Verifique se ele não está corrompido ou protegido por senha.');
  }

  // Remove marcadores de página inseridos por alguns extratores ("-- 1 of 3 --").
  const text = cleanExtractedText(raw.replace(/^\s*-- \d+ of \d+ --\s*$/gm, ''));
  if (countWords(text) < 20) {
    throw unprocessable(
      'Encontramos pouco ou nenhum texto no arquivo. Se for um PDF escaneado (imagem), copie e cole o texto manualmente.',
    );
  }
  return { text, sourceType, wordCount: countWords(text), suggestedTitle: titleFromFilename(filename) };
}
