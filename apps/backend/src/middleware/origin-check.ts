import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../lib/http-error';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function normalizeOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Proteção CSRF complementar ao SameSite=Lax: em métodos inseguros, quando
 * Origin (ou, na ausência dele, Referer) está presente, precisa bater com a
 * origem pública do web app (`WEB_ORIGIN`). Requisições sem nenhum dos dois
 * (ex.: chamadas server-to-server/curl) seguem adiante — sem cookie cross-site
 * do navegador, não há CSRF.
 */
export function createOriginCheck(webOrigin: string) {
  const allowedOrigin = normalizeOrigin(webOrigin) ?? webOrigin;

  return function originCheck(req: Request, _res: Response, next: NextFunction): void {
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const origin = req.get('origin');
    if (origin !== undefined) {
      if (normalizeOrigin(origin) === allowedOrigin) {
        next();
        return;
      }
      next(new HttpError(403, 'Origem da requisição não permitida'));
      return;
    }

    const referer = req.get('referer');
    if (referer !== undefined) {
      if (normalizeOrigin(referer) === allowedOrigin) {
        next();
        return;
      }
      next(new HttpError(403, 'Origem da requisição não permitida'));
      return;
    }

    next();
  };
}
