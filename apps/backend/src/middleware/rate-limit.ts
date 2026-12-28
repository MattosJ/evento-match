import type { Request, Response } from 'express';
import { ipKeyGenerator, rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';
import { logSecurityEvent } from '../lib/logger';
import { readSession } from '../lib/session';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
/** Limites generosos: usuário autenticado ou IP anônimo. */
const DEFAULT_API_LIMIT = 1000;
/** Fluxo OAuth (início + callback) por IP. */
const DEFAULT_AUTH_LIMIT = 60;

/** Autenticado → ID do usuário; anônimo → IP (normalizado para IPv6). */
export function rateLimitUserOrIpKey(req: Request): string {
  const session = readSession(req);
  if (session) return `user:${session.userId}`;
  return `ip:${ipKeyGenerator(req.ip ?? '')}`;
}

export function rateLimitIpKey(req: Request): string {
  return `ip:${ipKeyGenerator(req.ip ?? '')}`;
}

function createTooManyRequestsHandler(limiter: 'api' | 'auth') {
  return (_req: Request, res: Response): void => {
    // Não loga IP/chave do cliente (PII).
    logSecurityEvent('rate_limit_exceeded', { limiter });
    res.status(429).json({ error: 'Muitas requisições. Tente novamente em alguns minutos.' });
  };
}

export interface RateLimiters {
  api: RateLimitRequestHandler;
  auth: RateLimitRequestHandler;
}

/**
 * Cria os limitadores de taxa da API. Não há bypass de teste: os limites
 * valem em todos os ambientes (inclusive com NODE_ENV=test/production).
 */
export function createRateLimiters(
  options: { windowMs?: number; apiLimit?: number; authLimit?: number } = {},
): RateLimiters {
  const windowMs = options.windowMs ?? FIFTEEN_MINUTES_MS;
  const common = {
    windowMs,
    standardHeaders: 'draft-8' as const,
    legacyHeaders: false,
  };

  return {
    api: rateLimit({
      ...common,
      limit: options.apiLimit ?? DEFAULT_API_LIMIT,
      keyGenerator: (req) => rateLimitUserOrIpKey(req),
      handler: createTooManyRequestsHandler('api'),
    }),
    auth: rateLimit({
      ...common,
      limit: options.authLimit ?? DEFAULT_AUTH_LIMIT,
      keyGenerator: (req) => rateLimitIpKey(req),
      handler: createTooManyRequestsHandler('auth'),
    }),
  };
}
