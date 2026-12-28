import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import cookieParser from 'cookie-parser';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../middleware/error';
import { requireAuth, resolveOptionalUser } from '../middleware/require-auth';
import {
  readSession,
  setSessionCookie,
  shouldUseSecureCookies,
} from './session';

const prismaMock = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
  },
}));

vi.mock('./prisma', () => ({ prisma: prismaMock }));

const SESSION_SECRET = process.env.SESSION_SECRET!;

async function startTestServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = express();
  app.use(cookieParser(SESSION_SECRET));

  app.get('/set-new', (_req, res) => {
    setSessionCookie(res, 'user-1');
    res.status(204).end();
  });

  app.get('/set-legacy', (_req, res) => {
    res.cookie('eventos_session', 'user-1', { signed: true, httpOnly: true, path: '/' });
    res.status(204).end();
  });

  app.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  app.get('/optional', async (req, res) => {
    const user = await resolveOptionalUser(req, res);
    res.json({ user: user ?? null });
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

function findCookie(setCookies: string[], name: string): string | undefined {
  const cookie = setCookies.find((value) => value.startsWith(`${name}=`));
  return cookie?.split(';')[0];
}

function decodeSignedValue(cookiePair: string, name: string): string {
  return decodeURIComponent(cookiePair.slice(name.length + 1));
}

describe('sessão assinada (F-01)', () => {
  let baseUrl: string;
  let closeServer: () => Promise<void>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-29T12:00:00.000Z'));
    prismaMock.user.findUnique.mockReset();
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'user-1',
      name: 'User',
      email: 'user@example.com',
      avatarUrl: null,
    });
    ({ baseUrl, close: closeServer } = await startTestServer());
  });

  afterEach(async () => {
    await closeServer();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('emite cookie com userId.iat.exp e rejeita o cookie após a expiração', async () => {
    const response = await fetch(`${baseUrl}/set-new`, { redirect: 'manual' });
    const cookiePair = findCookie(response.headers.getSetCookie(), 'eventos_session');
    expect(cookiePair).toBeDefined();

    const decoded = decodeSignedValue(cookiePair!, 'eventos_session');
    expect(decoded.startsWith('s:')).toBe(true);
    const value = decoded.slice(2, decoded.lastIndexOf('.'));
    const [userId, iatRaw, expRaw] = value.split('.');
    expect(userId).toBe('user-1');
    expect(iatRaw).toBe(String(Math.floor(Date.parse('2026-12-29T12:00:00.000Z') / 1000)));
    expect(Number(expRaw) - Number(iatRaw)).toBe(30 * 24 * 60 * 60);

    const ok = await fetch(`${baseUrl}/me`, { headers: { cookie: cookiePair! } });
    expect(ok.status).toBe(200);

    vi.setSystemTime(new Date((Number(expRaw) + 1) * 1000));
    const expired = await fetch(`${baseUrl}/me`, { headers: { cookie: cookiePair! } });
    expect(expired.status).toBe(401);
  });

  it('aceita cookie legado somente até a data fixa e o reemite no formato novo', async () => {
    const legacyResponse = await fetch(`${baseUrl}/set-legacy`, { redirect: 'manual' });
    const legacyCookie = findCookie(
      legacyResponse.headers.getSetCookie(),
      'eventos_session',
    );
    expect(legacyCookie).toBeDefined();

    const me = await fetch(`${baseUrl}/me`, { headers: { cookie: legacyCookie! } });
    expect(me.status).toBe(200);

    const renewedCookie = findCookie(me.headers.getSetCookie(), 'eventos_session');
    expect(renewedCookie).toBeDefined();
    const renewedValue = decodeSignedValue(renewedCookie!, 'eventos_session');
    const payload = renewedValue.slice(2, renewedValue.lastIndexOf('.'));
    expect(payload.split('.')).toHaveLength(3);

    const optional = await fetch(`${baseUrl}/optional`, {
      headers: { cookie: legacyCookie! },
    });
    expect(optional.status).toBe(200);
    const optionalRenewed = findCookie(
      optional.headers.getSetCookie(),
      'eventos_session',
    );
    expect(optionalRenewed).toBeDefined();

    // Data final fixa: 2027-01-28T00:00:00.000Z. Um segundo depois o legado expira.
    vi.setSystemTime(new Date('2027-01-28T00:00:01.000Z'));
    const afterCutoff = await fetch(`${baseUrl}/me`, {
      headers: { cookie: legacyCookie! },
    });
    expect(afterCutoff.status).toBe(401);
  });

  it('marca cookies como Secure em produção ou origem https, sem precedência de ??', () => {
    expect(shouldUseSecureCookies('production', 'http://localhost:5173')).toBe(true);
    expect(shouldUseSecureCookies('development', 'https://eventos.example')).toBe(true);
    expect(shouldUseSecureCookies('development', 'http://localhost:5173')).toBe(false);
    expect(shouldUseSecureCookies('development', 'url-invalida')).toBe(false);
  });

  it('não aceita formatos de cookie desconhecidos ou cookies sem assinatura válida', () => {
    const req = {
      signedCookies: {
        eventos_session: 'user-1.abc.def',
      },
    } as unknown as Parameters<typeof readSession>[0];
    expect(readSession(req)).toBeUndefined();

    const expiredReq = {
      signedCookies: {
        eventos_session: 'user-1.100.200',
      },
    } as unknown as Parameters<typeof readSession>[0];
    expect(readSession(expiredReq)).toBeUndefined();
  });
});
