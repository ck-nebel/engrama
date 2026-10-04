/**
 * Utilitários de tempo baseados no conceito de "dia de estudo".
 *
 * O SM-2 trabalha com intervalos em DIAS. Para que um cartão com intervalo de
 * 1 dia revisado às 20h fique disponível na manhã seguinte (e não só às 20h),
 * os vencimentos são alinhados ao início do dia de estudo do usuário, que
 * começa em uma hora configurável (padrão: 4h, como no Anki). Assim, revisar
 * às 23h e novamente à 0h30 conta como o mesmo dia.
 */
import { DateTime } from 'luxon';

export interface DayConfig {
  timezone: string;
  dayStartHour: number;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

function safeZone(timezone: string): string {
  return DateTime.now().setZone(timezone).isValid ? timezone : 'America/Sao_Paulo';
}

/** Início (instante) do dia de estudo que contém `at`. */
export function studyDayStart(at: Date, cfg: DayConfig): DateTime {
  const zone = safeZone(cfg.timezone);
  const local = DateTime.fromJSDate(at, { zone });
  let start = local.set({ hour: cfg.dayStartHour, minute: 0, second: 0, millisecond: 0 });
  if (local < start) start = start.minus({ days: 1 });
  return start;
}

/** Chave ISO (AAAA-MM-DD) do dia de estudo que contém `at`. */
export function studyDayKey(at: Date, cfg: DayConfig): string {
  return studyDayStart(at, cfg).toISODate()!;
}

/** Instante em que vence um cartão revisado em `reviewedAt` com intervalo de `intervalDays` dias. */
export function dueDateFor(reviewedAt: Date, intervalDays: number, cfg: DayConfig): Date {
  return studyDayStart(reviewedAt, cfg).plus({ days: intervalDays }).toJSDate();
}

/** Fim (exclusivo) do dia de estudo atual. */
export function studyDayEnd(at: Date, cfg: DayConfig): Date {
  return studyDayStart(at, cfg).plus({ days: 1 }).toJSDate();
}

/**
 * Diferença, em dias de estudo, entre dois instantes (b - a).
 * Usado para medir o atraso em relação à data agendada.
 */
export function studyDaysBetween(a: Date, b: Date, cfg: DayConfig): number {
  const da = studyDayStart(a, cfg);
  const dbb = studyDayStart(b, cfg);
  return Math.round(dbb.diff(da, 'days').days);
}

/** Converte uma chave AAAA-MM-DD no instante de início desse dia de estudo. */
export function studyDayStartFromKey(key: string, cfg: DayConfig): Date {
  const zone = safeZone(cfg.timezone);
  return DateTime.fromISO(key, { zone }).set({ hour: cfg.dayStartHour }).toJSDate();
}

/** Lista de chaves de dias consecutivos, a partir de `startKey`. */
export function dayKeys(startKey: string, count: number): string[] {
  const start = DateTime.fromISO(startKey, { zone: 'utc' });
  return Array.from({ length: count }, (_, i) => start.plus({ days: i }).toISODate()!);
}

export function isValidTimezone(tz: string): boolean {
  return DateTime.now().setZone(tz).isValid;
}
