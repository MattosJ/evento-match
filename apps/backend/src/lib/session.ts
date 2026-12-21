import type { CookieOptions, Request, Response } from 'express';
import { env } from '../env';

export const SESSION_COOKIE = 'eventos_session';
export const OAUTH_STATE_COOKIE = 'eventos_oauth_state';

const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

function cookieOptions(maxAge: number): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}

/** Emite a sessão: cookie HttpOnly assinado (HMAC-SHA256) contendo apenas o userId. */
export function setSessionCookie(res: Response, userId: string): void {
  res.cookie(SESSION_COOKIE, userId, { ...cookieOptions(SESSION_MAX_AGE_MS), signed: true });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions(0));
}

/** Lê o userId da sessão; cookie ausente ou adulterado => undefined. */
export function getSessionUserId(req: Request): string | undefined {
  const signedCookies = (req as Request & { signedCookies?: Record<string, string | undefined> })
    .signedCookies;
  const userId = signedCookies?.[SESSION_COOKIE];
  return typeof userId === 'string' && userId.length > 0 ? userId : undefined;
}

/** Cookie comum (não assinado), usado para o state do OAuth. */
export function getCookie(req: Request, name: string): string | undefined {
  const cookies = (req as Request & { cookies?: Record<string, string | undefined> }).cookies;
  return cookies?.[name];
}
