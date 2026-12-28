import { once } from 'node:events';
import crypto from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';

const mocks = vi.hoisted(() => ({
  generateAuthUrl: vi.fn(),
  getToken: vi.fn(),
  verifyIdToken: vi.fn(),
  userFindUnique: vi.fn(),
  userUpsert: vi.fn(),
}));

vi.mock('google-auth-library', () => {
  class OAuth2Client {
    generateAuthUrl = mocks.generateAuthUrl;
    getToken = mocks.getToken;
    verifyIdToken = mocks.verifyIdToken;
  }
  return {
    OAuth2Client,
    CodeChallengeMethod: { S256: 'S256', Plain: 'plain' },
  };
});

vi.mock('../lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: mocks.userFindUnique,
      upsert: mocks.userUpsert,
    },
  },
}));

function findCookie(setCookies: string[], name: string): string | undefined {
  const cookie = setCookies.find((value) => value.startsWith(`${name}=`));
  if (!cookie) return undefined;
  const pair = cookie.split(';')[0]!;
  return decodeURIComponent(pair.slice(name.length + 1));
}

function cookieHeader(setCookies: string[]): string {
  return setCookies.map((value) => value.split(';')[0]!).join('; ');
}

describe('OAuth Google (F-02 e F-03)', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp();
    server = app.listen(0);
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.generateAuthUrl.mockImplementation(
      (options: Record<string, unknown>) =>
        `https://accounts.google.com/o/oauth2/v2/auth?state=${String(options.state)}`,
    );
  });

  async function beginFlow(): Promise<{
    state: string;
    nonce: string;
    verifier: string;
    cookie: string;
    setCookies: string[];
  }> {
    const response = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    expect(response.status).toBe(302);
    const setCookies = response.headers.getSetCookie();
    return {
      state: findCookie(setCookies, 'eventos_oauth_state') ?? '',
      nonce: findCookie(setCookies, 'eventos_oauth_nonce') ?? '',
      verifier: findCookie(setCookies, 'eventos_oauth_verifier') ?? '',
      cookie: cookieHeader(setCookies),
      setCookies,
    };
  }

  async function callback(
    flow: Awaited<ReturnType<typeof beginFlow>>,
    code = 'auth-code',
  ): Promise<Response> {
    return fetch(
      `${baseUrl}/api/auth/google/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(flow.state)}`,
      { headers: { cookie: flow.cookie }, redirect: 'manual' },
    );
  }

  it('inicia o fluxo com PKCE S256, nonce e cookies HttpOnly/Lax/Secure coerentes', async () => {
    const response = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    expect(response.status).toBe(302);

    const options = mocks.generateAuthUrl.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options.code_challenge_method).toBe('S256');
    expect(typeof options.code_challenge).toBe('string');
    expect(String(options.code_challenge)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(typeof options.state).toBe('string');
    expect(typeof options.nonce).toBe('string');

    const setCookies = response.headers.getSetCookie();
    const state = findCookie(setCookies, 'eventos_oauth_state');
    const nonce = findCookie(setCookies, 'eventos_oauth_nonce');
    const verifier = findCookie(setCookies, 'eventos_oauth_verifier');
    expect(state).toBe(options.state);
    expect(nonce).toBe(options.nonce);
    expect(verifier).toBeTruthy();
    expect(verifier!.length).toBeGreaterThanOrEqual(43);
    expect(options.code_challenge).toBe(
      crypto.createHash('sha256').update(verifier!).digest('base64url'),
    );

    for (const name of [
      'eventos_oauth_state',
      'eventos_oauth_nonce',
      'eventos_oauth_verifier',
    ]) {
      const raw = setCookies.find((cookie) => cookie.startsWith(`${name}=`));
      expect(raw).toBeDefined();
      expect(raw).toMatch(/HttpOnly/i);
      expect(raw).toMatch(/SameSite=Lax/i);
      expect(raw).toMatch(/Path=\//i);
      expect(raw).toMatch(/Max-Age=600/i);
    }
  });

  it('conclui login quando e-mail está verificado e nonce confere, enviando code_verifier', async () => {
    const flow = await beginFlow();
    mocks.getToken.mockResolvedValue({ tokens: { id_token: 'id-token-123' } });
    mocks.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-1',
        email: 'user@example.com',
        email_verified: true,
        nonce: flow.nonce,
        name: 'User Name',
        picture: 'https://example.com/avatar.png',
      }),
    });
    mocks.userUpsert.mockResolvedValue({ id: 'user-1' });

    const response = await callback(flow);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('http://localhost:5173/');
    expect(mocks.getToken).toHaveBeenCalledWith({
      code: 'auth-code',
      codeVerifier: flow.verifier,
    });
    expect(mocks.verifyIdToken).toHaveBeenCalledWith({
      idToken: 'id-token-123',
      audience: 'test-client-id',
    });
    expect(mocks.userUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { googleId: 'google-sub-1' } }),
    );
    expect(
      response.headers.getSetCookie().some((cookie) => cookie.startsWith('eventos_session=')),
    ).toBe(true);
  });

  it('rejeita login com email_verified falso ou ausente sem criar usuário/sessão', async () => {
    const payloads = [
      { email: 'user@example.com', email_verified: false },
      { email: 'user@example.com', email_verified: undefined },
      { email: undefined, email_verified: true },
    ];

    for (const extra of payloads) {
      vi.resetAllMocks();
      mocks.generateAuthUrl.mockImplementation(
        (options: Record<string, unknown>) =>
          `https://accounts.google.com/o/oauth2/v2/auth?state=${String(options.state)}`,
      );
      const flow = await beginFlow();
      mocks.getToken.mockResolvedValue({ tokens: { id_token: 'id-token' } });
      mocks.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'google-sub-1',
          name: 'User Name',
          nonce: flow.nonce,
          ...extra,
        }),
      });

      const response = await callback(flow);
      expect(response.status).toBe(401);
      expect(mocks.userUpsert).not.toHaveBeenCalled();
      expect(
        response.headers.getSetCookie().some((cookie) => cookie.startsWith('eventos_session=')),
      ).toBe(false);
    }
  });

  it('rejeita callback com nonce divergente', async () => {
    const flow = await beginFlow();
    mocks.getToken.mockResolvedValue({ tokens: { id_token: 'id-token' } });
    mocks.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-1',
        email: 'user@example.com',
        email_verified: true,
        nonce: 'nonce-divergente',
        name: 'User Name',
      }),
    });

    const response = await callback(flow);
    expect(response.status).toBe(401);
    expect(mocks.userUpsert).not.toHaveBeenCalled();
  });

  it('retorna 401 quando verifyIdToken lança erro, sem vazar 500', async () => {
    const flow = await beginFlow();
    mocks.getToken.mockResolvedValue({ tokens: { id_token: 'id-token' } });
    mocks.verifyIdToken.mockRejectedValue(new Error('token inválido'));

    const response = await callback(flow);
    expect(response.status).toBe(401);
    expect(mocks.userUpsert).not.toHaveBeenCalled();
  });

  it('registra evento de segurança sem PII/segredos em rejeição OAuth (F-14)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const flow = await beginFlow();
      mocks.getToken.mockResolvedValue({ tokens: { id_token: 'id-token-super-secreto' } });
      mocks.verifyIdToken.mockResolvedValue({
        getPayload: () => ({
          sub: 'google-sub-1',
          email: 'pii-secret@example.com',
          email_verified: false,
          nonce: flow.nonce,
          name: 'User Name',
        }),
      });

      const response = await callback(flow);
      expect(response.status).toBe(401);
      const logged = warnSpy.mock.calls.map((call) => String(call[0])).join('\n');
      expect(logged).toContain('security.oauth_rejected');
      expect(logged).toContain('email_unverified');
      expect(logged).not.toContain('pii-secret@example.com');
      expect(logged).not.toContain('id-token-super-secreto');
    } finally {
      warnSpy.mockRestore();
    }
  });
});
