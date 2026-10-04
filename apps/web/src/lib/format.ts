import { differenceInCalendarDays, format, formatDistanceToNowStrict, isToday, isTomorrow, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { extendTailwindMerge } from 'tailwind-merge';

const twMerge = extendTailwindMerge({ extend: { theme: { shadow: ['card'] } } });

/** Junta classes do Tailwind resolvendo conflitos (a última vence: `w-full` + `w-20` → `w-20`). */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return twMerge(classes.filter(Boolean).join(' '));
}

const toDate = (d: string | Date) => (typeof d === 'string' ? parseISO(d) : d);

export function formatDate(d: string | Date, pattern = "d 'de' MMM 'de' yyyy"): string {
  return format(toDate(d), pattern, { locale: ptBR });
}

export function formatDateTime(d: string | Date): string {
  return format(toDate(d), "d 'de' MMM, HH:mm", { locale: ptBR });
}

export function formatRelative(d: string | Date): string {
  return formatDistanceToNowStrict(toDate(d), { locale: ptBR, addSuffix: true });
}

/** "hoje", "amanhã", "em 6 dias", "em 3 semanas"... */
export function formatDue(d: string | Date | null): string {
  if (!d) return '—';
  const date = toDate(d);
  if (date.getTime() <= Date.now() || isToday(date)) return 'hoje';
  if (isTomorrow(date)) return 'amanhã';
  const days = differenceInCalendarDays(date, new Date());
  if (days < 14) return `em ${days} dias`;
  if (days < 60) return `em ${Math.round(days / 7)} semanas`;
  return `em ${Math.round(days / 30)} meses`;
}

export function formatInterval(days: number): string {
  if (days <= 0) return '—';
  if (days === 1) return '1 dia';
  if (days < 30) return `${days} dias`;
  if (days < 365) return `${Math.round(days / 30)} ${Math.round(days / 30) === 1 ? 'mês' : 'meses'}`;
  return `${(days / 365).toFixed(1).replace('.', ',')} anos`;
}

export function formatPercent(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return `${(v * 100).toFixed(digits).replace('.', ',')}%`;
}

export function formatNumber(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function formatDuration(ms: number): string {
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec} s`;
  const min = Math.floor(totalSec / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h ${min % 60} min`;
}

export function pluralize(n: number, singular: string, plural: string): string {
  return `${n.toLocaleString('pt-BR')} ${n === 1 ? singular : plural}`;
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** Código de convite em dois blocos, mais fácil de ler e ditar: "ABCDEFGH" → "ABCD-EFGH". */
export function formatInviteCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** Como a API interpreta o código digitado: sem diferenciar maiúsculas e ignorando espaços e hífens. */
export function normalizeInviteCode(input: string): string {
  return input.toUpperCase().replace(/[\s\-‐‑‒–—―−]+/g, '');
}

export function shortDate(iso: string): string {
  return format(parseISO(iso), 'dd/MM', { locale: ptBR });
}

export function weekdayShort(iso: string): string {
  return format(parseISO(iso), 'EEEEEE', { locale: ptBR });
}
