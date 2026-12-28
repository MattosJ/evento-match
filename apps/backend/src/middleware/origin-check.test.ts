import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';

describe('F-13: validação de Origin/Referer em métodos inseguros', () => {
  let server: Server;
  let baseUrl: string;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeAll(async () => {
    server = createApp().listen(0);
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('aceita Origin igual a WEB_ORIGIN e requisição sem Origin/Referer', async () => {
    const allowed = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { origin: 'http://localhost:5173' },
    });
    expect(allowed.status).toBe(204);

    const noHeaders = await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST' });
    expect(noHeaders.status).toBe(204);
  });

  it('rejeita Origin divergente ou nulo em métodos inseguros', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const response = await fetch(`${baseUrl}/api/auth/logout`, {
        method,
        headers: { origin: 'https://evil.example' },
      });
      expect(response.status).toBe(403);
      expect(response.headers.get('set-cookie')).toBeNull();
      const body = (await response.json()) as { error: string };
      expect(body.error).toBeTruthy();
    }

    const nullOrigin = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { origin: 'null' },
    });
    expect(nullOrigin.status).toBe(403);

    const logged = warnSpy.mock.calls.map((call: unknown[]) => String(call[0])).join('\n');
    expect(logged).toContain('security.csrf_origin_rejected');
    expect(logged).not.toContain('evil.example');
  });

  it('valida Referer quando Origin está ausente', async () => {
    const allowed = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { referer: 'http://localhost:5173/grupo/ABC234' },
    });
    expect(allowed.status).toBe(204);

    const evil = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { referer: 'https://evil.example/grupo/ABC234' },
    });
    expect(evil.status).toBe(403);

    const invalid = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { referer: 'nao-e-url' },
    });
    expect(invalid.status).toBe(403);
  });

  it('não bloqueia métodos seguros', async () => {
    const response = await fetch(`${baseUrl}/api/health`, {
      headers: { origin: 'https://evil.example' },
    });
    expect(response.status).toBe(200);
  });

  it('rejeita escrita autenticada com Origin divergente antes da rota', async () => {
    const response = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Evento' }),
    });
    expect(response.status).toBe(403);
  });
});
