import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../lib/http-error';
import { prisma } from '../lib/prisma';
import { getSessionUserId } from '../lib/session';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

declare module 'express-serve-static-core' {
  interface Request {
    /** Populado por requireAuth. */
    user: AuthUser;
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const userId = getSessionUserId(req);
  if (!userId) {
    throw new HttpError(401, 'Não autenticado');
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new HttpError(401, 'Sessão inválida');
  }

  req.user = { id: user.id, name: user.name, email: user.email, avatarUrl: user.avatarUrl };
  next();
}

/**
 * Resolve o usuário da sessão sem exigir autenticação.
 * Retorna undefined quando não há cookie válido ou o usuário não existe mais.
 */
export async function resolveOptionalUser(req: Request): Promise<AuthUser | undefined> {
  const userId = getSessionUserId(req);
  if (!userId) return undefined;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return undefined;

  return { id: user.id, name: user.name, email: user.email, avatarUrl: user.avatarUrl };
}
