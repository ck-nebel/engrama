/**
 * Indicadores de progresso do estudante — os mesmos que a validação do
 * projeto prevê registrar: taxa de acertos, distribuição por nível de Bloom e
 * por dificuldade, aderência ao calendário, evolução dos intervalos e
 * retenção estimada (com verificação da calibração da estimativa).
 */
import { and, eq, gte, isNotNull, lt, sql, type SQL } from 'drizzle-orm';
import { DateTime } from 'luxon';
import { db } from '../../db/client.js';
import { cards, materials, reviews, type User } from '../../db/schema.js';
import { DAY_MS, dayKeys, studyDayKey, studyDayStart, studyDayStartFromKey, type DayConfig } from '../../lib/time.js';
import { summarizeCards } from '../materials/materials.service.js';
import { averageRetrievability } from '../srs/retention.js';
import { dayConfig } from '../users/user.dto.js';

/** Expressão SQL da chave do dia de estudo (AAAA-MM-DD) de uma coluna de data. */
function dayKeySql(col: SQL | typeof reviews.answeredAt | typeof cards.dueAt, cfg: DayConfig): SQL<string> {
  return sql<string>`to_char((${col} at time zone ${cfg.timezone}) - make_interval(hours => ${cfg.dayStartHour}::int), 'YYYY-MM-DD')`;
}

/** Filtro das revisões que contam como "primeira tentativa avaliada" (exclui re-drill e prática livre). */
const firstAttempt = (userId: string) =>
  and(eq(reviews.userId, userId), eq(reviews.isRedrill, false), eq(reviews.isPractice, false), isNotNull(reviews.quality));

function ratio(a: number, b: number): number | null {
  return b > 0 ? a / b : null;
}

export function computeStreak(dayKeysStudied: string[], todayKey: string): { current: number; longest: number } {
  const set = new Set(dayKeysStudied);
  const sorted = [...set].sort();
  let longest = 0;
  let run = 0;
  let prev: DateTime | null = null;
  for (const k of sorted) {
    const d = DateTime.fromISO(k, { zone: 'utc' });
    run = prev && Math.round(d.diff(prev, 'days').days) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  // A sequência atual conta até hoje, ou até ontem se ainda não estudou hoje.
  let current = 0;
  let cursor = DateTime.fromISO(todayKey, { zone: 'utc' });
  if (!set.has(todayKey)) cursor = cursor.minus({ days: 1 });
  while (set.has(cursor.toISODate()!)) {
    current++;
    cursor = cursor.minus({ days: 1 });
  }
  return { current, longest };
}

export async function getOverview(user: User, now = new Date()) {
  const cfg = dayConfig(user);
  const d7 = new Date(now.getTime() - 7 * DAY_MS);
  const d30 = new Date(now.getTime() - 30 * DAY_MS);

  const [states, [materialCount], [agg], days, [adh]] = await Promise.all([
    db
      .select({
        materialId: cards.materialId,
        status: cards.status,
        flagged: cards.flagged,
        dueAt: cards.dueAt,
        lastReviewedAt: cards.lastReviewedAt,
        intervalDays: cards.intervalDays,
      })
      .from(cards)
      .where(eq(cards.userId, user.id)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(materials)
      .where(eq(materials.userId, user.id)),
    db
      .select({
        total: sql<number>`count(*)::int`,
        passed: sql<number>`count(*) filter (where ${reviews.quality} >= 3)::int`,
        total7: sql<number>`count(*) filter (where ${gte(reviews.answeredAt, d7)})::int`,
        passed7: sql<number>`count(*) filter (where ${gte(reviews.answeredAt, d7)} and ${reviews.quality} >= 3)::int`,
        total30: sql<number>`count(*) filter (where ${gte(reviews.answeredAt, d30)})::int`,
        passed30: sql<number>`count(*) filter (where ${gte(reviews.answeredAt, d30)} and ${reviews.quality} >= 3)::int`,
        mature30: sql<number>`count(*) filter (where ${gte(reviews.answeredAt, d30)} and ${reviews.wasNew} = false)::int`,
        maturePassed30: sql<number>`count(*) filter (where ${gte(reviews.answeredAt, d30)} and ${reviews.wasNew} = false and ${reviews.quality} >= 3)::int`,
        time7: sql<number>`coalesce(sum(${reviews.responseTimeMs}) filter (where ${gte(reviews.answeredAt, d7)}), 0)::bigint`,
        timeTotal: sql<number>`coalesce(sum(${reviews.responseTimeMs}), 0)::bigint`,
      })
      .from(reviews)
      .where(firstAttempt(user.id)),
    db
      .selectDistinct({ day: dayKeySql(reviews.answeredAt, cfg) })
      .from(reviews)
      .where(and(eq(reviews.userId, user.id), isNotNull(reviews.quality))),
    db
      .select({
        scheduled: sql<number>`count(*)::int`,
        onTime: sql<number>`count(*) filter (where ${reviews.daysLate} = 0)::int`,
        avgLate: sql<number | null>`avg(${reviews.daysLate})::float`,
      })
      .from(reviews)
      .where(and(firstAttempt(user.id), isNotNull(reviews.daysLate), gte(reviews.answeredAt, d30))),
  ]);

  const reviewed = states.filter((c) => c.status === 'active');
  const streak = computeStreak(
    days.map((d) => d.day),
    studyDayKey(now, cfg),
  );

  return {
    cards: summarizeCards(states, now),
    materials: materialCount?.n ?? 0,
    streak,
    reviews: {
      total: agg?.total ?? 0,
      last7d: agg?.total7 ?? 0,
      last30d: agg?.total30 ?? 0,
    },
    accuracy: {
      allTime: ratio(agg?.passed ?? 0, agg?.total ?? 0),
      last7d: ratio(agg?.passed7 ?? 0, agg?.total7 ?? 0),
      last30d: ratio(agg?.passed30 ?? 0, agg?.total30 ?? 0),
    },
    /** Acertos em revisões de cartões já estudados (não novos) nos últimos 30 dias. */
    observedRetention30d: ratio(agg?.maturePassed30 ?? 0, agg?.mature30 ?? 0),
    retention: {
      now: averageRetrievability(reviewed, now),
      in7d: averageRetrievability(reviewed, new Date(now.getTime() + 7 * DAY_MS)),
      in30d: averageRetrievability(reviewed, new Date(now.getTime() + 30 * DAY_MS)),
    },
    studyTimeMs: { last7d: Number(agg?.time7 ?? 0), total: Number(agg?.timeTotal ?? 0) },
    adherence: {
      scheduledReviews30d: adh?.scheduled ?? 0,
      onTimeRate: ratio(adh?.onTime ?? 0, adh?.scheduled ?? 0),
      avgDaysLate: adh?.avgLate ?? null,
    },
  };
}

export async function getHistory(user: User, days: number, now = new Date()) {
  const cfg = dayConfig(user);
  const todayKey = studyDayKey(now, cfg);
  const startKey = DateTime.fromISO(todayKey, { zone: 'utc' })
    .minus({ days: days - 1 })
    .toISODate()!;
  const since = studyDayStartFromKey(startKey, cfg);

  const rows = await db
    .select({
      day: dayKeySql(reviews.answeredAt, cfg),
      reviews: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.isPractice} = false)::int`,
      passed: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.isPractice} = false and ${reviews.quality} >= 3)::int`,
      newCards: sql<number>`count(*) filter (where ${reviews.wasNew} = true)::int`,
      redrills: sql<number>`count(*) filter (where ${reviews.isRedrill} = true)::int`,
      practice: sql<number>`count(*) filter (where ${reviews.isPractice} = true)::int`,
      timeMs: sql<number>`coalesce(sum(${reviews.responseTimeMs}), 0)::bigint`,
    })
    .from(reviews)
    .where(and(eq(reviews.userId, user.id), isNotNull(reviews.quality), gte(reviews.answeredAt, since)))
    .groupBy(sql`1`);

  const byDay = new Map(rows.map((r) => [r.day, r]));
  return dayKeys(startKey, days).map((date) => {
    const r = byDay.get(date);
    return {
      date,
      reviews: r?.reviews ?? 0,
      passed: r?.passed ?? 0,
      newCards: r?.newCards ?? 0,
      redrills: r?.redrills ?? 0,
      practice: r?.practice ?? 0,
      timeMs: Number(r?.timeMs ?? 0),
    };
  });
}

export async function getForecast(user: User, days: number, now = new Date()) {
  const cfg = dayConfig(user);
  const todayKey = studyDayKey(now, cfg);
  const todayStart = studyDayStart(now, cfg).toJSDate();
  const endKey = DateTime.fromISO(todayKey, { zone: 'utc' }).plus({ days }).toISODate()!;
  const end = studyDayStartFromKey(endKey, cfg);

  const [overdue] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(cards)
    .where(and(eq(cards.userId, user.id), eq(cards.status, 'active'), lt(cards.dueAt, todayStart)));

  const rows = await db
    .select({ day: dayKeySql(cards.dueAt, cfg), due: sql<number>`count(*)::int` })
    .from(cards)
    .where(and(eq(cards.userId, user.id), eq(cards.status, 'active'), gte(cards.dueAt, todayStart), lt(cards.dueAt, end)))
    .groupBy(sql`1`);
  const byDay = new Map(rows.map((r) => [r.day, r.due]));
  return dayKeys(todayKey, days).map((date, i) => ({
    date,
    due: (byDay.get(date) ?? 0) + (i === 0 ? (overdue?.n ?? 0) : 0),
    overdue: i === 0 ? (overdue?.n ?? 0) : 0,
  }));
}

export async function getBreakdown(user: User) {
  const where = firstAttempt(user.id);
  const group = async (col: typeof reviews.bloomLevel | typeof reviews.difficulty | typeof reviews.questionType) =>
    db
      .select({
        key: sql<string>`${col}::text`,
        reviews: sql<number>`count(*)::int`,
        passed: sql<number>`count(*) filter (where ${reviews.quality} >= 3)::int`,
        autoGraded: sql<number>`count(*) filter (where ${reviews.isCorrect} is not null)::int`,
        autoCorrect: sql<number>`count(*) filter (where ${reviews.isCorrect} = true)::int`,
        avgQuality: sql<number>`avg(${reviews.quality})::float`,
        avgResponseMs: sql<number | null>`avg(${reviews.responseTimeMs})::float`,
      })
      .from(reviews)
      .where(where)
      .groupBy(sql`1`)
      .orderBy(sql`1`);

  const [byBloom, byDifficulty, byType, qualities, cardsByBloom] = await Promise.all([
    group(reviews.bloomLevel),
    group(reviews.difficulty),
    group(reviews.questionType),
    db
      .select({ quality: reviews.quality, n: sql<number>`count(*)::int` })
      .from(reviews)
      .where(where)
      .groupBy(reviews.quality),
    db
      .select({ key: sql<string>`${cards.bloomLevel}::text`, n: sql<number>`count(*)::int` })
      .from(cards)
      .where(and(eq(cards.userId, user.id), eq(cards.status, 'active')))
      .groupBy(sql`1`),
  ]);
  const withAcc = <T extends { reviews: number; passed: number }>(rows: T[]) =>
    rows.map((r) => ({ ...r, accuracy: ratio(r.passed, r.reviews) }));
  const histogram = [0, 0, 0, 0, 0, 0];
  for (const q of qualities) if (q.quality !== null) histogram[q.quality] = q.n;
  return {
    byBloom: withAcc(byBloom),
    byDifficulty: withAcc(byDifficulty),
    byType: withAcc(byType),
    qualityHistogram: histogram,
    cardsByBloom: Object.fromEntries(cardsByBloom.map((r) => [r.key, r.n])),
  };
}

export async function getIntervals(user: User, weeks: number, now = new Date()) {
  const since = new Date(now.getTime() - weeks * 7 * DAY_MS);
  const weekly = await db
    .select({
      week: sql<string>`to_char(date_trunc('week', ${reviews.answeredAt} at time zone ${user.timezone}), 'YYYY-MM-DD')`,
      reviews: sql<number>`count(*)::int`,
      avgInterval: sql<number>`avg(${reviews.newIntervalDays})::float`,
      medianInterval: sql<number>`percentile_cont(0.5) within group (order by ${reviews.newIntervalDays})::float`,
      avgEase: sql<number>`avg(${reviews.newEaseFactor})::float`,
    })
    .from(reviews)
    .where(and(firstAttempt(user.id), isNotNull(reviews.newIntervalDays), gte(reviews.answeredAt, since)))
    .groupBy(sql`1`)
    .orderBy(sql`1`);

  const [dist] = await db
    .select({
      d1: sql<number>`count(*) filter (where ${cards.intervalDays} between 1 and 1)::int`,
      d2to6: sql<number>`count(*) filter (where ${cards.intervalDays} between 2 and 6)::int`,
      d7to20: sql<number>`count(*) filter (where ${cards.intervalDays} between 7 and 20)::int`,
      d21to59: sql<number>`count(*) filter (where ${cards.intervalDays} between 21 and 59)::int`,
      d60plus: sql<number>`count(*) filter (where ${cards.intervalDays} >= 60)::int`,
      avgEase: sql<number | null>`avg(${cards.easeFactor}) filter (where ${cards.lastReviewedAt} is not null)::float`,
    })
    .from(cards)
    .where(and(eq(cards.userId, user.id), eq(cards.status, 'active'), isNotNull(cards.lastReviewedAt)));

  return {
    weekly,
    distribution: [
      { bucket: '1 dia', count: dist?.d1 ?? 0 },
      { bucket: '2–6 dias', count: dist?.d2to6 ?? 0 },
      { bucket: '7–20 dias', count: dist?.d7to20 ?? 0 },
      { bucket: '21–59 dias', count: dist?.d21to59 ?? 0 },
      { bucket: '60+ dias', count: dist?.d60plus ?? 0 },
    ],
    avgEase: dist?.avgEase ?? null,
  };
}

/**
 * Calibração da retenção estimada: agrupa as revisões pela probabilidade de
 * recordação prevista no momento da revisão e compara com a taxa real de
 * acertos. Se a estimativa for boa, os pontos ficam próximos da diagonal.
 */
export async function getCalibration(user: User) {
  const rows = await db
    .select({
      bin: sql<number>`least(floor(${reviews.predictedRecall} * 10), 9)::int`,
      n: sql<number>`count(*)::int`,
      predicted: sql<number>`avg(${reviews.predictedRecall})::float`,
      observed: sql<number>`avg(case when ${reviews.quality} >= 3 then 1 else 0 end)::float`,
    })
    .from(reviews)
    .where(and(firstAttempt(user.id), isNotNull(reviews.predictedRecall)))
    .groupBy(sql`1`)
    .orderBy(sql`1`);
  return rows.map((r) => ({ range: [r.bin / 10, (r.bin + 1) / 10], n: r.n, predicted: r.predicted, observed: r.observed }));
}

export async function getCalendarMonth(user: User, month: string, now = new Date()) {
  const cfg = dayConfig(user);
  const first = DateTime.fromISO(`${month}-01`, { zone: 'utc' });
  const daysInMonth = first.daysInMonth ?? 30;
  const keys = dayKeys(first.toISODate()!, daysInMonth);
  const todayKey = studyDayKey(now, cfg);
  const from = studyDayStartFromKey(keys[0]!, cfg);
  const to = studyDayStartFromKey(first.plus({ months: 1 }).toISODate()!, cfg);

  const [past, future] = await Promise.all([
    db
      .select({
        day: dayKeySql(reviews.answeredAt, cfg),
        reviews: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.isPractice} = false)::int`,
        passed: sql<number>`count(*) filter (where ${reviews.isRedrill} = false and ${reviews.isPractice} = false and ${reviews.quality} >= 3)::int`,
        newCards: sql<number>`count(*) filter (where ${reviews.wasNew} = true)::int`,
      })
      .from(reviews)
      .where(
        and(eq(reviews.userId, user.id), isNotNull(reviews.quality), gte(reviews.answeredAt, from), lt(reviews.answeredAt, to)),
      )
      .groupBy(sql`1`),
    getForecast(user, 62, now),
  ]);
  const pastByDay = new Map(past.map((p) => [p.day, p]));
  const dueByDay = new Map(future.map((f) => [f.date, f.due]));
  return keys.map((date) => {
    const p = pastByDay.get(date);
    return {
      date,
      isToday: date === todayKey,
      isPast: date < todayKey,
      reviews: p?.reviews ?? 0,
      passed: p?.passed ?? 0,
      newCards: p?.newCards ?? 0,
      due: date >= todayKey ? (dueByDay.get(date) ?? 0) : 0,
    };
  });
}

/** Detalhe de um dia do calendário: revisões feitas (passado) ou cartões agendados (hoje/futuro). */
export async function getDayDetail(user: User, date: string, now = new Date()) {
  const cfg = dayConfig(user);
  const start = studyDayStartFromKey(date, cfg);
  const end = new Date(DateTime.fromJSDate(start).plus({ days: 1 }).toMillis());
  const todayKey = studyDayKey(now, cfg);
  const todayStart = studyDayStart(now, cfg).toJSDate();

  const done = await db
    .select({
      cardId: reviews.cardId,
      question: cards.question,
      materialTitle: materials.title,
      quality: reviews.quality,
      isRedrill: reviews.isRedrill,
      answeredAt: reviews.answeredAt,
    })
    .from(reviews)
    .innerJoin(cards, eq(cards.id, reviews.cardId))
    .innerJoin(materials, eq(materials.id, reviews.materialId))
    .where(
      and(eq(reviews.userId, user.id), isNotNull(reviews.quality), gte(reviews.answeredAt, start), lt(reviews.answeredAt, end)),
    )
    .orderBy(reviews.answeredAt)
    .limit(300);

  let scheduled: { cardId: string; question: string; materialTitle: string; dueAt: Date | null; topic: string }[] = [];
  if (date >= todayKey) {
    const lower = date === todayKey ? new Date(0) : start;
    const upper = date === todayKey ? new Date(Math.max(end.getTime(), todayStart.getTime())) : end;
    scheduled = await db
      .select({
        cardId: cards.id,
        question: cards.question,
        materialTitle: materials.title,
        dueAt: cards.dueAt,
        topic: cards.topic,
      })
      .from(cards)
      .innerJoin(materials, eq(materials.id, cards.materialId))
      .where(and(eq(cards.userId, user.id), eq(cards.status, 'active'), gte(cards.dueAt, lower), lt(cards.dueAt, upper)))
      .orderBy(cards.dueAt)
      .limit(300);
  }
  return { date, done, scheduled };
}
