import { describe, expect, it, vi } from 'vitest';
import { api, ApiError, qs } from './api';

function mockFetch(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('api', () => {
  it('envia JSON com cookie e devolve o corpo da resposta', async () => {
    const fetch = mockFetch(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await expect(api.post('/materials', { title: 'X' })).resolves.toEqual({ ok: true });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('/api/materials');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(init.body).toBe(JSON.stringify({ title: 'X' }));
  });

  it('não define Content-Type ao enviar arquivos (o navegador define o boundary)', async () => {
    const fetch = mockFetch(async () => new Response('{}', { status: 200 }));
    const form = new FormData();
    form.append('file', new Blob(['texto']), 'a.txt');
    await api.upload('/materials/extract', form);
    expect(fetch.mock.calls[0]![1].headers).toBeUndefined();
    expect(fetch.mock.calls[0]![1].body).toBe(form);
  });

  it('trata 204 como sucesso sem corpo', async () => {
    mockFetch(async () => new Response(null, { status: 204 }));
    await expect(api.delete('/materials/1')).resolves.toBeUndefined();
  });

  it('converte o erro padronizado da API em ApiError', async () => {
    mockFetch(
      async () =>
        new Response(JSON.stringify({ error: { code: 'conflict', message: 'E-mail já cadastrado.' } }), { status: 409 }),
    );
    const err = await api.post('/auth/register', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: 'conflict', message: 'E-mail já cadastrado.' });
  });

  it('usa mensagem genérica quando o erro não é JSON', async () => {
    mockFetch(async () => new Response('<html>Bad gateway</html>', { status: 502 }));
    await expect(api.get('/me')).rejects.toMatchObject({ status: 502, message: 'Erro 502' });
  });

  it('informa falha de conexão com status 0', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(api.get('/me')).rejects.toMatchObject({ status: 0 });
  });
});

describe('qs', () => {
  it('ignora valores vazios e codifica os demais', () => {
    expect(qs({ q: 'fotossíntese', page: 2, empty: '', none: null, undef: undefined, flag: false })).toBe(
      '?q=fotoss%C3%ADntese&page=2&flag=false',
    );
    expect(qs({})).toBe('');
  });
});
