// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { isChunkLoadError, RouteErrorPage } from './RouteErrorPage';

function Boom({ error }: { error: unknown }): never {
  throw error;
}

function renderWithError(error: unknown) {
  const router = createMemoryRouter([{ path: '/', element: <Boom error={error} />, errorElement: <RouteErrorPage /> }]);
  return render(<RouterProvider router={router} />);
}

describe('isChunkLoadError', () => {
  it('reconhece as mensagens dos navegadores para módulos que não carregaram', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/x.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});

describe('RouteErrorPage', () => {
  beforeEach(() => {
    // O React registra no console os erros capturados pela rota; aqui eles são esperados.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    sessionStorage.clear();
  });

  it('mostra uma mensagem amigável e os detalhes técnicos de um erro comum', () => {
    renderWithError(new Error('Falha simulada'));
    expect(screen.getByRole('heading', { name: 'Algo deu errado' })).toBeTruthy();
    expect(screen.getByText('Falha simulada')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Recarregar' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ir para o início' }).getAttribute('href')).toBe('/');
  });

  it('explica que há uma versão nova quando o JavaScript da página não carrega', () => {
    // Simula uma recarga automática recente: o componente não deve recarregar de novo (evita laço).
    sessionStorage.setItem('engrama-chunk-reload', String(Date.now()));
    renderWithError(new TypeError('Failed to fetch dynamically imported module: /assets/Page-abc.js'));
    expect(screen.getByRole('heading', { name: 'A plataforma foi atualizada' })).toBeTruthy();
    expect(screen.queryByText('Detalhes técnicos')).toBeNull();
  });
});
