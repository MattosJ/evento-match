import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import cookieParser from 'cookie-parser';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { setSessionCookie } from '../lib/session';
import { errorHandler } from './error';
import { createRateLimiters, rateLimitUserOrIpKey } from './rate-limit';

const SESSION_SECRET = process.env.SESSION_SECRET!;

async function startMiniApp(options: { apiLimit: number; authLimit: number }): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cookieParser(SESSION_SECRET));
  const limiters = createRateLimiters({ windowMs: 60_000, ...options });

  app.get('/login/:id', (req, res) => {
    setSessionCookie(res, req.params.id);
    res.json({ ok: true });
  });
  app.use('/api', limiters.api);
  app.use('/api/auth/google', limiters.auth);
  app.get('/api/ping', (req, res) => {
    res.json({ key: rateLimitUserOrIpKey(req) });
  });
  app.get('/api/auth/google', (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler);

  const server = app.listen(0);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

async function login(baseUrl: string, userId: string): Promise<string> {
  const response = await fetch(`${baseUrl}/login/${userId}`);
  const setCookie = response.headers.getSetCookie()[0]!;
  return setCookie.split(';')[0]!;
}

describe('F-06: rate limiting', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('limita requisições anônimas por IP e mantém buckets separados entre IPs', async () => {
    const { baseUrl, close } = await startMiniApp({ apiLimit: 2, authLimit: 10 });
    try {
      const first = await fetch(`${baseUrl}/api/ping`);
      expect(first.status).toBe(200);
      expect(((await first.json()) as { key: string }).key).toMatch(/^ip:/);

      expect((await fetch(`${baseUrl}/api/ping`)).status).toBe(200);
      const blocked = await fetch(`${baseUrl}/api/ping`);
      expect(blocked.status).toBe(429);
      expect(await blocked.json()).toMatchObject({ error: expect.any(String) });

      const logged = (console.warn as unknown as ReturnType<typeof vi.fn>).mock.calls
        .map((call) => String(call[0]))
        .join('\n');
      expect(logged).toContain('security.rate_limit_exceeded');
      expect(logged).not.toContain('127.0.0.1');

      const otherIp = await fetch(`${baseUrl}/api/ping`, {
        headers: { 'x-forwarded-for': '203.0.113.50' },
      });
      expect(otherIp.status).toBe(200);
    } finally {
      await close();
    }
  });

  it('limita rotas autenticadas por ID de usuário, não por IP', async () => {
    const { baseUrl, close } = await startMiniApp({ apiLimit: 2, authLimit: 10 });
    try {
      const cookieA = await login(baseUrl, 'user-a');
      const cookieB = await login(baseUrl, 'user-b');

      const firstA = await fetch(`${baseUrl}/api/ping`, { headers: { cookie: cookieA } });
      expect(firstA.status).toBe(200);
      expect(((await firstA.json()) as { key: string }).key).toBe('user:user-a');

      expect(
        (await fetch(`${baseUrl}/api/ping`, { headers: { cookie: cookieA } })).status,
      ).toBe(200);
      expect(
        (await fetch(`${baseUrl}/api/ping`, { headers: { cookie: cookieA } })).status,
      ).toBe(429);

      // Outro usuário no mesmo IP não é afetado pelo limite do usuário A.
      const firstB = await fetch(`${baseUrl}/api/ping`, { headers: { cookie: cookieB } });
      expect(firstB.status).toBe(200);
      expect(((await firstB.json()) as { key: string }).key).toBe('user:user-b');

      // Anônimos no mesmo IP também têm bucket próprio.
      expect((await fetch(`${baseUrl}/api/ping`)).status).toBe(200);
    } finally {
      await close();
    }
  });

  it('limita fluxo OAuth anônimo por IP', async () => {
    const { baseUrl, close } = await startMiniApp({ apiLimit: 10, authLimit: 1 });
    try {
      expect((await fetch(`${baseUrl}/api/auth/google`)).status).toBe(200);
      const second = await fetch(`${baseUrl}/api/auth/google`);
      expect(second.status).toBe(429);

      const otherIp = await fetch(`${baseUrl}/api/auth/google`, {
        headers: { 'x-forwarded-for': '203.0.113.60' },
      });
      expect(otherIp.status).toBe(200);
    } finally {
      await close();
    }
  });

  it('não possui bypass de teste e ignora cabeçalhos de bypass', async () => {
    const { baseUrl, close } = await startMiniApp({ apiLimit: 1, authLimit: 10 });
    try {
      expect((await fetch(`${baseUrl}/api/ping`)).status).toBe(200);
      const attempts: Array<Record<string, string>> = [
        { 'x-test-bypass': '1' },
        { 'x-skip-rate-limit': '1' },
        { 'x-test-mode': 'true' },
      ];
      for (const headers of attempts) {
        const response = await fetch(`${baseUrl}/api/ping`, { headers });
        expect(response.status).toBe(429);
      }
    } finally {
      await close();
    }
  });

  it('aplica os limiters padrão no app montado', async () => {
    const server: Server = createApp().listen(0);
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;
    try {
      const health = await fetch(`${baseUrl}/api/health`);
      expect(health.status).toBe(200);
      expect(health.headers.get('ratelimit') ?? health.headers.get('ratelimit-policy')).toBeTruthy();

      let blockedStatus = 0;
      for (let i = 0; i < 61; i++) {
        const response = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
        blockedStatus = response.status;
        if (blockedStatus === 429) break;
      }
      expect(blockedStatus).toBe(429);

      const bypassAttempt = await fetch(`${baseUrl}/api/auth/google`, {
        redirect: 'manual',
        headers: { 'x-test-bypass': '1' },
      });
      expect(bypassAttempt.status).toBe(429);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});
