import crypto from 'node:crypto';
import { Router, type CookieOptions } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../env';
import { HttpError } from '../lib/http-error';
import { prisma } from '../lib/prisma';
import {
  clearSessionCookie,
  getCookie,
  OAUTH_STATE_COOKIE,
  setSessionCookie,
} from '../lib/session';
import { requireAuth } from '../middleware/require-auth';

export const authRouter = Router();

const googleClient = new OAuth2Client(
  env.GOOGLE_CLIENT_ID,
  env.GOOGLE_CLIENT_SECRET,
  env.GOOGLE_REDIRECT_URL,
);

// Secure apenas quando o app é servido via HTTPS (ex.: atrás de proxy/Caddy/Vercel).
const secureCookie =
  process.env.WEB_ORIGIN?.startsWith('https://') ?? process.env.NODE_ENV === 'production';

const oauthStateCookieBaseOptions: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: secureCookie,
  path: '/',
};

const oauthStateCookieOptions: CookieOptions = {
  ...oauthStateCookieBaseOptions,
  maxAge: 10 * 60 * 1000,
};

/** Inicia o fluxo OAuth do Google: redireciona o navegador para o consentimento. */
authRouter.get('/google', (_req, res) => {
  const state = crypto.randomBytes(16).toString('hex');
  res.cookie(OAUTH_STATE_COOKIE, state, oauthStateCookieOptions);
  res.redirect(
    googleClient.generateAuthUrl({
      scope: ['openid', 'email', 'profile'],
      state,
      prompt: 'select_account',
    }),
  );
});

/** Callback do Google: valida state + code, faz upsert do usuário e emite a sessão. */
authRouter.get('/google/callback', async (req, res) => {
  const code = asString(req.query.code);
  const state = asString(req.query.state);
  const expectedState = getCookie(req, OAUTH_STATE_COOKIE);

  if (!code || !state || !expectedState || state !== expectedState) {
    throw new HttpError(400, 'Falha na validação do fluxo OAuth (state inválido)');
  }
  res.clearCookie(OAUTH_STATE_COOKIE, oauthStateCookieBaseOptions);

  let idToken: string | undefined;
  try {
    const { tokens } = await googleClient.getToken(code);
    idToken = tokens.id_token ?? undefined;
  } catch {
    throw new HttpError(401, 'Código de autorização do Google inválido ou expirado');
  }
  if (!idToken) {
    throw new HttpError(502, 'Google não retornou um id_token');
  }

  const ticket = await googleClient.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID });
  const profile = ticket.getPayload();
  if (!profile?.sub) {
    throw new HttpError(502, 'Não foi possível ler o perfil do Google');
  }

  const user = await prisma.user.upsert({
    where: { googleId: profile.sub },
    create: {
      googleId: profile.sub,
      name: profile.name ?? profile.email ?? 'Usuário Google',
      email: profile.email ?? '',
      avatarUrl: profile.picture ?? null,
    },
    update: {
      name: profile.name ?? profile.email ?? 'Usuário Google',
      email: profile.email ?? '',
      avatarUrl: profile.picture ?? null,
    },
  });

  setSessionCookie(res, user.id);
  res.redirect(`${env.WEB_ORIGIN}/`);
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.status(204).send();
});

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
