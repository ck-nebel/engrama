/**
 * Ajuste da URL de conexão com o PostgreSQL.
 *
 * Serviços gerenciados (ex.: Neon) fornecem URLs com `sslmode=require`. A versão atual do
 * node-postgres já trata `require`, `prefer` e `verify-ca` como `verify-full` (verifica o
 * certificado do servidor), mas emite um aviso de segurança a cada inicialização. Aqui o modo é
 * explicitado como `verify-full`: o comportamento continua o mesmo e o aviso desaparece.
 * Quem precisar da semântica do libpq pode acrescentar `uselibpqcompat=true` à URL.
 */
const ALIASES_OF_VERIFY_FULL = new Set(['require', 'prefer', 'verify-ca']);

export function normalizeDatabaseUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url; // formato não padrão: usa como está
  }
  const mode = parsed.searchParams.get('sslmode');
  if (!mode || !ALIASES_OF_VERIFY_FULL.has(mode) || parsed.searchParams.get('uselibpqcompat') === 'true') return url;
  parsed.searchParams.set('sslmode', 'verify-full');
  return parsed.toString();
}
