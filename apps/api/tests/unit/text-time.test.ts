import { describe, expect, it } from 'vitest';
import { toCsv } from '../../src/lib/csv.js';
import {
  cleanExtractedText,
  countWords,
  excerptFidelity,
  normalizeForMatch,
  splitSentences,
  textSimilarity,
} from '../../src/lib/text.js';
import { dueDateFor, studyDayKey, studyDaysBetween, studyDayStart } from '../../src/lib/time.js';

const SOURCE = `A prática de recuperação consiste em evocar informações da memória.
Roediger e Karpicke (2006) mostraram que estudantes testados retêm mais conteúdo após uma semana
do que estudantes que apenas releem o material.`;

describe('texto', () => {
  it('normaliza acentos, caixa e pontuação', () => {
    expect(normalizeForMatch('Prática  de RECUPERAÇÃO!')).toBe('pratica de recuperacao');
  });

  it('conta palavras', () => {
    // "Olá", "mundo", "Teste-de" (palavra composta), "contagem", "123"
    expect(countWords('Olá, mundo! Teste-de contagem 123.')).toBe(5);
  });

  it('fidelidade = 1 quando o trecho aparece literalmente (mesmo com quebras de linha)', () => {
    expect(excerptFidelity('estudantes testados retêm mais conteúdo após uma semana do que', SOURCE)).toBe(1);
  });

  it('fidelidade parcial quando o trecho foi levemente alterado', () => {
    const f = excerptFidelity('estudantes que fazem testes retêm mais conteúdo após uma semana', SOURCE);
    expect(f).toBeGreaterThan(0.5);
    expect(f).toBeLessThan(1);
  });

  it('fidelidade baixa para trechos inventados', () => {
    expect(excerptFidelity('A fotossíntese ocorre nos cloroplastos das células vegetais', SOURCE)).toBeLessThan(0.3);
  });

  it('similaridade detecta perguntas duplicadas', () => {
    expect(textSimilarity('O que é prática de recuperação?', 'O que é a prática de recuperação?')).toBeGreaterThan(0.9);
    expect(textSimilarity('O que é prática de recuperação?', 'Quem propôs o algoritmo SM-2?')).toBeLessThan(0.2);
  });

  it('divide frases respeitando abreviações e decimais', () => {
    const s = splitSentences('O Dr. Silva mediu 2.5 litros. Depois saiu. Tudo certo!');
    expect(s).toEqual(['O Dr. Silva mediu 2.5 litros.', 'Depois saiu.', 'Tudo certo!']);
  });

  it('limpa texto extraído de PDF', () => {
    const raw = 'Linha com exem-\nplo quebrado.\n\n\n\n12\nFim   do   texto.';
    expect(cleanExtractedText(raw)).toBe('Linha com exemplo quebrado.\n\nFim do texto.');
  });
});

describe('dia de estudo', () => {
  const cfg = { timezone: 'America/Sao_Paulo', dayStartHour: 4 };

  it('antes das 4h ainda conta como o dia anterior', () => {
    // 02:30 em São Paulo (UTC-3) = 05:30 UTC
    expect(studyDayKey(new Date('2026-10-02T05:30:00Z'), cfg)).toBe('2026-10-01');
    expect(studyDayKey(new Date('2026-10-02T07:30:00Z'), cfg)).toBe('2026-10-02');
  });

  it('o vencimento é o início do dia de estudo + intervalo', () => {
    // revisado às 20h do dia 01/10 (23:00 UTC), intervalo 1 → vence às 4h do dia 02/10 (07:00 UTC)
    const due = dueDateFor(new Date('2026-10-01T23:00:00Z'), 1, cfg);
    expect(due.toISOString()).toBe('2026-10-02T07:00:00.000Z');
    expect(studyDayStart(due, cfg).toISO()).toContain('2026-10-02T04:00:00');
  });

  it('calcula dias de atraso', () => {
    const due = new Date('2026-10-02T07:00:00Z');
    expect(studyDaysBetween(due, new Date('2026-10-02T20:00:00Z'), cfg)).toBe(0);
    expect(studyDaysBetween(due, new Date('2026-10-05T12:00:00Z'), cfg)).toBe(3);
  });
});

describe('csv', () => {
  it('escapa aspas, vírgulas e quebras de linha', () => {
    const csv = toCsv([{ a: 'x,y', b: 'diz "oi"', c: 1 }]);
    expect(csv).toBe('﻿a,b,c\r\n"x,y","diz ""oi""",1\r\n');
  });
});
