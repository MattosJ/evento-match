import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../lib/http-error';
import { prisma } from '../lib/prisma';
import { readSession, setSessionCookie } from '../lib/session';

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

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const session = readSession(req);
  if (!session) {
    throw new HttpError(401, 'Não autenticado');
  }

  const user = await prisma.user.findUnique({ where: { id: session.userId } });
  if (!user) {
    throw new HttpError(401, 'Sessão inválida');
  }

  if (session.legacy) {
    setSessionCookie(res, user.id);
  }

  req.user = { id: user.id, name: user.name, email: user.email, avatarUrl: user.avatarUrl };
  next();
}

/**
 * Resolve o usuário da sessão sem exigir autenticação.
 * Retorna undefined quando não há cookie válido ou o usuário não existe mais.
 */
export async function resolveOptionalUser(
  req: Request,
  res?: Response,
): Promise<AuthUser | undefined> {
  const session = readSession(req);
  if (!session) return undefined;

  const user = await prisma.user.findUnique({ where: { id: session.userId } });
  if (!user) return undefined;

  if (session.legacy && res) {
    setSessionCookie(res, user.id);
  }

  return { id: user.id, name: user.name, email: user.email, avatarUrl: user.avatarUrl };
}
