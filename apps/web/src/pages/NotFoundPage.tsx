import { LinkButton } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="text-6xl font-semibold tracking-tight text-primary">404</div>
      <h1 className="mt-4 text-xl font-semibold">Página não encontrada</h1>
      <p className="mt-1 text-muted">O endereço pode estar errado ou a página foi removida.</p>
      <LinkButton to="/" className="mt-6">
        Voltar ao início
      </LinkButton>
    </div>
  );
}
