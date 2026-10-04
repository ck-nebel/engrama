/**
 * Resumo da atividade de estudo dos membros de um grupo — calculado na leitura
 * (os grupos são pequenos), com o fuso horário e o início do "dia de estudo"
 * de CADA membro, pelas mesmas regras das estatísticas pessoais
 * (`stats.service.ts`).
 *
 * Privacidade: daqui só saem contagens agregadas — nunca respostas, perguntas
 * ou materiais. Os dias exatos em que cada membro estudou ficam internos
 * (servem apenas para o resumo do grupo).
 */
import { and, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import { DateTime } from 'luxon';
import { db } from '../../db/client.js';
import { reviews, users } from '../../db/schema.js';
import { DAY_MS, studyDayKey, type DayConfig } from '../../lib/time.js';
import { computeStreak } from '../stats/stats.service.js';

/** A meta semanal considera os últimos 7 dias de estudo, incluindo hoje. */
export const WEEK_DAYS = 7;
/** Até quantos dias para trás a sequência atual é calculada. */
export const STREAK_LOOKBACK_DAYS = 60;

export interface MemberActivity {
  /** Dias distintos com pelo menos uma revisão avaliada, entre os últimos 7 dias de estudo. */
  daysThisWeek: number;
  /** Respostas avaliadas na primeira tentativa nos últimos 7 dias (sem repetições do mesmo dia nem prática livre). */
  reviews7d: number;
  /** Proporção dessas respostas com nota ≥ 3 (nula quando não há respostas). */
  accuracy7d: number | null;
  /** Dias seguidos com estudo até hoje (ou até ontem, se ainda não estudou hoje). */
  currentStreak: number;
  lastStudiedAt: Date | null;
  /** Dias (AAAA-MM-DD) com estudo nos últimos 7 dias — uso interno, não é enviado aos colegas. */
  weekDayKeys: string[];
}

export const EMPTY_ACTIVITY: MemberActivity = {
  daysThisWeek: 0,
  reviews7d: 0,
  accuracy7d: null,
  currentStreak: 0,
  lastStudiedAt: null,
  weekDayKeys: [],
};

/** Linha agregada por dia de estudo: `reviews`/`passed` contam só as primeiras tentativas dos últimos 7 dias. */
export interface ActivityDayRow {
  day: string;
  reviews: number;
  passed: number;
}

function shiftKey(key: string, days: number): string {
  return DateTime.fromISO(key, { zone: 'utc' }).plus({ days }).toISODate()!;
}

/** Resume a atividade de um membro a partir das linhas por dia (função pura). */
export function summarizeActivity(rows: ActivityDayRow[], todayKey: string, lastStudiedAt: Date | null): MemberActivity {
  const weekStart = shiftKey(todayKey, -(WEEK_DAYS - 1));
  const lookbackStart = shiftKey(todayKey, -(STREAK_LOOKBACK_DAYS - 1));
  const days = [...new Set(rows.map((r) => r.day))].filter((d) => d >= lookbackStart && d <= todayKey);
  const weekDayKeys = days.filter((d) => d >= weekStart).sort();
  const reviews7d = rows.reduce((s, r) => s + r.reviews, 0);
  const passed7d = rows.reduce((s, r) => s + r.passed, 0);
  return {
    daysThisWeek: weekDayKeys.length,
    reviews7d,
    accuracy7d: reviews7d > 0 ? passed7d / reviews7d : null,
    currentStreak: computeStreak(days, todayKey).current,
    lastStudiedAt,
    weekDayKeys,
  };
}

export interface GroupSummary {
  memberCount: number;
  membersMeetingGoal: number;
  /** Revisões (primeira tentativa) de todos os membros nos últimos 7 dias. */
  reviews7d: number;
  /** Dias, entre os últimos 7, em que pelo menos um membro estudou. */
  activeDays7d: number;
  /** Progresso coletivo rumo à meta (0–1): soma dos dias de cada membro, limitados à meta, sobre membros × meta. */
  goalProgress: number;
}

/** Resumo do grupo — cooperativo: soma o esforço de todos em direção à meta comum (função pura). */
export function summarizeGroup(activities: MemberActivity[], weeklyGoalDays: number): GroupSummary {
  const memberCount = activities.length;
  const goal = Math.max(1, weeklyGoalDays);
  const credited = activities.reduce((s, a) => s + Math.min(a.daysThisWeek, goal), 0);
  return {
    memberCount,
    membersMeetingGoal: activities.filter((a) => a.daysThisWeek >= goal).length,
    reviews7d: activities.reduce((s, a) => s + a.reviews7d, 0),
    activeDays7d: Math.min(WEEK_DAYS, new Set(activities.flatMap((a) => a.weekDayKeys)).size),
    goalProgress: memberCount > 0 ? credited / (memberCount * goal) : 0,
  };
}

export interface ActivityMember extends DayConfig {
  userId: string;
}

/**
 * Atividade de vários usuários em duas consultas: uma agregada por usuário e
 * dia de estudo (a chave do dia usa o fuso e a hora de início de cada um, lidos
 * da tabela users) e outra com a data do último estudo.
 */
export async function memberActivity(members: ActivityMember[], now = new Date()): Promise<Map<string, MemberActivity>> {
  const configs = new Map(members.map((m) => [m.userId, m]));
  const ids = [...configs.keys()];
  const result = new Map<string, MemberActivity>();
  if (ids.length === 0) return result;

  // Um dia a mais de margem cobre qualquer fuso horário e hora de início do dia.
  const since = new Date(now.getTime() - (STREAK_LOOKBACK_DAYS + 1) * DAY_MS);
  const d7 = new Date(now.getTime() - WEEK_DAYS * DAY_MS);
  const firstAttempt7d = and(eq(reviews.isRedrill, false), eq(reviews.isPractice, false), gte(reviews.answeredAt, d7));

  const [dayRows, lastRows] = await Promise.all([
    db
      .select({
        userId: reviews.userId,
        day: sql<string>`to_char((${reviews.answeredAt} at time zone ${users.timezone}) - make_interval(hours => ${users.dayStartHour}::int), 'YYYY-MM-DD')`,
        reviews: sql<number>`count(*) filter (where ${firstAttempt7d})::int`,
        passed: sql<number>`count(*) filter (where ${firstAttempt7d} and ${reviews.quality} >= 3)::int`,
      })
      .from(reviews)
      .innerJoin(users, eq(users.id, reviews.userId))
      .where(and(inArray(reviews.userId, ids), isNotNull(reviews.quality), gte(reviews.answeredAt, since)))
      .groupBy(sql`1`, sql`2`),
    db
      .select({ userId: reviews.userId, last: sql<string | null>`max(${reviews.answeredAt})` })
      .from(reviews)
      .where(and(inArray(reviews.userId, ids), isNotNull(reviews.quality)))
      .groupBy(reviews.userId),
  ]);

  const rowsByUser = new Map<string, ActivityDayRow[]>();
  for (const r of dayRows) {
    const list = rowsByUser.get(r.userId);
    if (list) list.push(r);
    else rowsByUser.set(r.userId, [r]);
  }
  const lastByUser = new Map(lastRows.map((r) => [r.userId, r.last ? new Date(r.last) : null]));

  for (const [userId, cfg] of configs) {
    const todayKey = studyDayKey(now, cfg);
    result.set(userId, summarizeActivity(rowsByUser.get(userId) ?? [], todayKey, lastByUser.get(userId) ?? null));
  }
  return result;
}
