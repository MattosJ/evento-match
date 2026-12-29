import type { CookieOptions, Request, Response } from 'express';
import { env } from '../env';

const SESSION_COOKIE = 'eventos_session';
export const OAUTH_STATE_COOKIE = 'eventos_oauth_state';
export const OAUTH_NONCE_COOKIE = 'eventos_oauth_nonce';
export const OAUTH_VERIFIER_COOKIE = 'eventos_oauth_verifier';

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000;

/**
 * Data final fixa da janela de transição para cookies legados (sem iat/exp):
 * 30 dias após o deploy do Lote 1 (2026-12-28). NUNCA calcular a partir do boot.
 *
 * TODO(F-01) — após 2027-01-28T00:00:00Z:
 *   1. Remover o branch `if (!raw.includes('.'))` em `readSession` abaixo
 *      (aceite do formato legado `userId` sem `iat`/`exp`).
 *   2. Remover o campo `legacy` de `SessionInfo` e os reemissions de cookie
 *      legado em `requireAuth` (`if (session.legacy) setSessionCookie(...)`).
 *   3. Remover/ajustar o teste "aceita cookie legado somente até a data fixa"
 *      em `session.test.ts` e a constante `LEGACY_SESSION_GRACE_UNTIL_MS`.
 *   4. Atualizar a seção "Sessão legada (F-01)" em SECURITY.md.
 *
 * Rastreabilidade: a constante é fixa (não deriva do boot) para que o corte
 * seja idempotente entre deploys/restarts; ver SECURITY.md — pendência F-01.
 */
export const LEGACY_SESSION_GRACE_UNTIL_MS = Date.UTC(2027, 0, 28, 0, 0, 0);

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Cookies Secure em produção ou quando a origem pública é https. */
export function shouldUseSecureCookies(nodeEnv: string, webOrigin: string): boolean {
  return nodeEnv === 'production' || isHttpsUrl(webOrigin);
}

function cookieOptions(maxAge: number): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookies(env.NODE_ENV, env.WEB_ORIGIN),
    path: '/',
    maxAge,
  };
}

export interface SessionInfo {
  userId: string;
  legacy: boolean;
}

/** Emite a sessão: cookie HttpOnly assinado contendo `userId.iat.exp` (epoch em segundos). */
export function setSessionCookie(res: Response, userId: string): void {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + SESSION_MAX_AGE_SECONDS;
  res.cookie(SESSION_COOKIE, `${userId}.${iat}.${exp}`, {
    ...cookieOptions(SESSION_MAX_AGE_MS),
    signed: true,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions(0));
}

/** Lê a sessão assinada; ausente, adulterada ou expirada => undefined. */
export function readSession(req: Request): SessionInfo | undefined {
  const signedCookies = (req as Request & { signedCookies?: Record<string, string | undefined> })
    .signedCookies;
  const raw = signedCookies?.[SESSION_COOKIE];
  if (typeof raw !== 'string' || raw.length === 0) return undefined;

  if (!raw.includes('.')) {
    // Formato legado (apenas userId): aceito somente dentro da janela fixa.
    if (Date.now() > LEGACY_SESSION_GRACE_UNTIL_MS) return undefined;
    return { userId: raw, legacy: true };
  }

  const parts = raw.split('.');
  if (parts.length !== 3) return undefined;
  const [userId, iatRaw, expRaw] = parts;
  if (!userId || !iatRaw || !expRaw) return undefined;
  if (!/^\d+$/.test(iatRaw) || !/^\d+$/.test(expRaw)) return undefined;

  const iat = Number(iatRaw);
  const exp = Number(expRaw);
  if (!Number.isSafeInteger(iat) || !Number.isSafeInteger(exp) || exp <= iat) return undefined;
  if (exp <= Math.floor(Date.now() / 1000)) return undefined;

  return { userId, legacy: false };
}

/** Cookie comum (não assinado), usado no fluxo OAuth. */
export function getCookie(req: Request, name: string): string | undefined {
  const cookies = (req as Request & { cookies?: Record<string, string | undefined> }).cookies;
  return cookies?.[name];
}
