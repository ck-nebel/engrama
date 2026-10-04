import { House, RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { Button, buttonClasses } from '@/components/ui/button';
import { NotFoundPage } from '@/pages/NotFoundPage';

const RELOAD_KEY = 'engrama-chunk-reload';

/**
 * Falha ao baixar o JavaScript de uma página. Acontece quando uma nova versão é publicada
 * com a aba aberta: os arquivos antigos (com hash no nome) deixam de existir no servidor.
 */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  return /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk .* failed|module script/i.test(
    message,
  );
}

function describe(error: unknown): string {
  if (isRouteErrorResponse(error)) return `${error.status} ${error.statusText}`.trim();
  if (error instanceof Error) return error.message;
  return String(error ?? '');
}

/** Tela exibida quando uma página falha ao carregar ou ao renderizar (em vez da tela padrão do roteador). */
export function RouteErrorPage() {
  const error = useRouteError();
  const outdated = isChunkLoadError(error);

  // Versão nova publicada: recarrega sozinho uma vez (o guarda evita um laço de recargas).
  useEffect(() => {
    if (!outdated) return;
    try {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
      if (Date.now() - last > 60_000) {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
        window.location.reload();
      }
    } catch {
      // armazenamento indisponível: o botão "Recarregar" resolve
    }
  }, [outdated]);

  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;

  const detail = describe(error);
  return (
    <div role="alert" className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-6 py-10 text-center">
      <h1 className="text-xl font-semibold">{outdated ? 'A plataforma foi atualizada' : 'Algo deu errado'}</h1>
      <p className="mt-2 text-muted">
        {outdated
          ? 'Uma nova versão foi publicada enquanto esta página estava aberta. Recarregue para continuar — as respostas que você já enviou estão salvas.'
          : 'Ocorreu um erro inesperado ao exibir esta página. Tente recarregar; se o problema continuar, avise o pesquisador responsável.'}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button icon={<RefreshCw className="h-4 w-4" aria-hidden />} onClick={() => window.location.reload()}>
          Recarregar
        </Button>
        {/* Navegação completa (não a do roteador): recomeça a aplicação do zero. */}
        <a href="/" className={buttonClasses('outline')}>
          <House className="h-4 w-4" aria-hidden />
          Ir para o início
        </a>
      </div>
      {!outdated && detail && (
        <details className="mt-6 w-full text-left text-xs text-muted">
          <summary className="cursor-pointer">Detalhes técnicos</summary>
          <pre className="mt-2 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3">{detail}</pre>
        </details>
      )}
    </div>
  );
}
