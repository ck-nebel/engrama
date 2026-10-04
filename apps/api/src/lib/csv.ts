/** Serialização CSV (RFC 4180) com separador configurável. */
export function toCsv<T extends Record<string, unknown>>(rows: T[], columns?: (keyof T & string)[], separator = ','): string {
  const cols = columns ?? (rows[0] ? (Object.keys(rows[0]) as (keyof T & string)[]) : []);
  const escape = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    let s: string;
    if (value instanceof Date) s = value.toISOString();
    else if (typeof value === 'object') s = JSON.stringify(value);
    else s = String(value);
    if (s.includes('"') || s.includes(separator) || s.includes('\n') || s.includes('\r')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [cols.join(separator)];
  for (const row of rows) lines.push(cols.map((c) => escape(row[c])).join(separator));
  // BOM para que o Excel abra corretamente com acentos.
  return '﻿' + lines.join('\r\n') + '\r\n';
}
