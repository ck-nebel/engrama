import { and, desc, eq, sql } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import { cards, generationJobs, materials, reviews, type SourceType } from '../../db/schema.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { countWords } from '../../lib/text.js';
import { cardRetrievability, maturity } from '../srs/retention.js';

export interface MaterialInput {
  title: string;
  subject?: string | null;
  content: string;
  sourceType?: SourceType;
  sourceFilename?: string | null;
}

export const MIN_MATERIAL_WORDS = 30;

function validateContent(content: string): { content: string; wordCount: number } {
  const c = content.replace(/\r\n?/g, '\n').trim();
  if (c.length > env.materialMaxChars) {
    throw badRequest(
      `O material tem ${c.length.toLocaleString('pt-BR')} caracteres; o limite é ${env.materialMaxChars.toLocaleString('pt-BR')}. Divida-o em partes (por capítulo, por exemplo).`,
    );
  }
  const wordCount = countWords(c);
  if (wordCount < MIN_MATERIAL_WORDS) {
    throw badRequest(`O material é curto demais (${wordCount} palavras). Envie pelo menos ${MIN_MATERIAL_WORDS} palavras.`);
  }
  return { content: c, wordCount };
}

export async function createMaterial(userId: string, input: MaterialInput) {
  const { content, wordCount } = validateContent(input.content);
  const [m] = await db
    .insert(materials)
    .values({
      userId,
      title: input.title.trim(),
      subject: input.subject?.trim() || null,
      content,
      wordCount,
      sourceType: input.sourceType ?? 'text',
      sourceFilename: input.sourceFilename ?? null,
    })
    .returning();
  return m!;
}

export async function getOwnedMaterial(userId: string, id: string) {
  const [m] = await db
    .select()
    .from(materials)
    .where(and(eq(materials.id, id), eq(materials.userId, userId)))
    .limit(1);
  if (!m) throw notFound('Material não encontrado.');
  return m;
}

export async function updateMaterial(
  userId: string,
  id: string,
  input: Partial<Pick<MaterialInput, 'title' | 'subject' | 'content'>>,
) {
  await getOwnedMaterial(userId, id);
  const patch: Partial<typeof materials.$inferInsert> = {};
  if (input.title !== undefined) patch.title = input.title.trim();
  if (input.subject !== undefined) patch.subject = input.subject?.trim() || null;
  if (input.content !== undefined) {
    const v = validateContent(input.content);
    patch.content = v.content;
    patch.wordCount = v.wordCount;
  }
  const [m] = await db.update(materials).set(patch).where(eq(materials.id, id)).returning();
  return m!;
}

export async function deleteMaterial(userId: string, id: string) {
  await getOwnedMaterial(userId, id);
  await db.delete(materials).where(eq(materials.id, id));
}

interface CardState {
  materialId: string;
  status: 'active' | 'suspended';
  flagged: boolean;
  dueAt: Date | null;
  lastReviewedAt: Date | null;
  intervalDays: number;
}

export function summarizeCards(list: CardState[], now = new Date()) {
  const s = {
    total: list.length,
    active: 0,
    suspended: 0,
    flagged: 0,
    new: 0,
    learning: 0,
    young: 0,
    mature: 0,
    dueNow: 0,
    estimatedRetention: null as number | null,
  };
  let rSum = 0;
  let rN = 0;
  for (const c of list) {
    if (c.flagged) s.flagged++;
    if (c.status === 'suspended') {
      s.suspended++;
      continue;
    }
    s.active++;
    s[maturity(c)]++;
    if (c.dueAt && c.dueAt <= now) s.dueNow++;
    const r = cardRetrievability(c, now);
    if (r !== null) {
      rSum += r;
      rN++;
    }
  }
  s.estimatedRetention = rN ? rSum / rN : null;
  return s;
}

async function cardStates(userId: string, materialId?: string): Promise<CardState[]> {
  return db
    .select({
      materialId: cards.materialId,
      status: cards.status,
      flagged: cards.flagged,
      dueAt: cards.dueAt,
      lastReviewedAt: cards.lastReviewedAt,
      intervalDays: cards.intervalDays,
    })
    .from(cards)
    .where(materialId ? and(eq(cards.userId, userId), eq(cards.materialId, materialId)) : eq(cards.userId, userId));
}

/** Taxa de acerto (nota ≥ 3) nas revisões avaliadas de cada material, excluindo repetições do mesmo dia. */
async function accuracyByMaterial(userId: string) {
  const rows = await db
    .select({
      materialId: reviews.materialId,
      total: sql<number>`count(*)::int`,
      passed: sql<number>`count(*) filter (where ${reviews.quality} >= 3)::int`,
    })
    .from(reviews)
    .where(and(eq(reviews.userId, userId), sql`${reviews.quality} is not null`, eq(reviews.isRedrill, false)))
    .groupBy(reviews.materialId);
  return new Map(rows.map((r) => [r.materialId, r]));
}

export async function listMaterials(userId: string) {
  const [rows, states, acc] = await Promise.all([
    db
      .select({
        id: materials.id,
        title: materials.title,
        subject: materials.subject,
        sourceType: materials.sourceType,
        sourceFilename: materials.sourceFilename,
        wordCount: materials.wordCount,
        evaluationPool: materials.evaluationPool,
        createdAt: materials.createdAt,
        updatedAt: materials.updatedAt,
        preview: sql<string>`left(${materials.content}, 220)`,
      })
      .from(materials)
      .where(eq(materials.userId, userId))
      .orderBy(desc(materials.updatedAt)),
    cardStates(userId),
    accuracyByMaterial(userId),
  ]);
  const byMaterial = new Map<string, CardState[]>();
  for (const c of states) {
    const list = byMaterial.get(c.materialId);
    if (list) list.push(c);
    else byMaterial.set(c.materialId, [c]);
  }
  const now = new Date();
  return rows.map((m) => {
    const a = acc.get(m.id);
    return {
      ...m,
      stats: {
        ...summarizeCards(byMaterial.get(m.id) ?? [], now),
        reviews: a?.total ?? 0,
        accuracy: a && a.total > 0 ? a.passed / a.total : null,
      },
    };
  });
}

export async function getMaterialDetail(userId: string, id: string) {
  const material = await getOwnedMaterial(userId, id);
  const [states, jobs, acc] = await Promise.all([
    cardStates(userId, id),
    db.select().from(generationJobs).where(eq(generationJobs.materialId, id)).orderBy(desc(generationJobs.createdAt)).limit(10),
    accuracyByMaterial(userId),
  ]);
  const a = acc.get(id);
  const keyConcepts = jobs.find((j) => j.status === 'succeeded' && j.keyConcepts.length > 0)?.keyConcepts ?? [];
  return {
    material,
    stats: {
      ...summarizeCards(states),
      reviews: a?.total ?? 0,
      accuracy: a && a.total > 0 ? a.passed / a.total : null,
    },
    jobs,
    keyConcepts,
  };
}
