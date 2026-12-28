import crypto from 'node:crypto';
import { Router, type CookieOptions, type Response } from 'express';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import { env } from '../env';
import { HttpError } from '../lib/http-error';
import { logEvent, logSecurityEvent } from '../lib/logger';
import { prisma } from '../lib/prisma';
import {
  clearSessionCookie,
  getCookie,
  OAUTH_NONCE_COOKIE,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE,
  setSessionCookie,
  shouldUseSecureCookies,
} from '../lib/session';
import { requireAuth } from '../middleware/require-auth';

export const authRouter = Router();

const googleClient = new OAuth2Client(
  env.GOOGLE_CLIENT_ID,
  env.GOOGLE_CLIENT_SECRET,
  env.GOOGLE_REDIRECT_URL,
);

// Secure em produção ou com origem pública HTTPS (ex.: Vercel/Caddy).
const secureCookie = shouldUseSecureCookies(env.NODE_ENV, env.WEB_ORIGIN);

const oauthCookieBaseOptions: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: secureCookie,
  path: '/',
};

const oauthCookieOptions: CookieOptions = {
  ...oauthCookieBaseOptions,
  maxAge: 10 * 60 * 1000,
};

function clearOAuthCookies(res: Response): void {
  res.clearCookie(OAUTH_STATE_COOKIE, oauthCookieBaseOptions);
  res.clearCookie(OAUTH_NONCE_COOKIE, oauthCookieBaseOptions);
  res.clearCookie(OAUTH_VERIFIER_COOKIE, oauthCookieBaseOptions);
}

function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

/** Inicia o fluxo OAuth do Google: redireciona o navegador para o consentimento. */
authRouter.get('/google', (_req, res) => {
  const state = crypto.randomBytes(16).toString('hex');
  const nonce = crypto.randomBytes(16).toString('hex');
  const { verifier, challenge } = createPkcePair();

  res.cookie(OAUTH_STATE_COOKIE, state, oauthCookieOptions);
  res.cookie(OAUTH_NONCE_COOKIE, nonce, oauthCookieOptions);
  res.cookie(OAUTH_VERIFIER_COOKIE, verifier, oauthCookieOptions);

  res.redirect(
    googleClient.generateAuthUrl({
      scope: ['openid', 'email', 'profile'],
      state,
      nonce,
      prompt: 'select_account',
      code_challenge: challenge,
      code_challenge_method: CodeChallengeMethod.S256,
    }),
  );
});

/** Callback do Google: valida state + PKCE + nonce + code, faz upsert do usuário e emite a sessão. */
authRouter.get('/google/callback', async (req, res) => {
  const code = asString(req.query.code);
  const state = asString(req.query.state);
  const expectedState = getCookie(req, OAUTH_STATE_COOKIE);
  const expectedNonce = getCookie(req, OAUTH_NONCE_COOKIE);
  const codeVerifier = getCookie(req, OAUTH_VERIFIER_COOKIE);

  clearOAuthCookies(res);

  if (
    !code ||
    !state ||
    !expectedState ||
    state !== expectedState ||
    !expectedNonce ||
    !codeVerifier
  ) {
    logSecurityEvent('oauth_rejected', { reason: 'invalid_state' });
    throw new HttpError(400, 'Falha na validação do fluxo OAuth (state inválido)');
  }

  let idToken: string | undefined;
  try {
    const { tokens } = await googleClient.getToken({ code, codeVerifier });
    idToken = tokens.id_token ?? undefined;
  } catch {
    logSecurityEvent('oauth_rejected', { reason: 'code_exchange_failed' });
    throw new HttpError(401, 'Código de autorização do Google inválido ou expirado');
  }
  if (!idToken) {
    logSecurityEvent('oauth_rejected', { reason: 'missing_id_token' });
    throw new HttpError(502, 'Google não retornou um id_token');
  }

  let profile;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: env.GOOGLE_CLIENT_ID,
    });
    profile = ticket.getPayload();
  } catch {
    logSecurityEvent('oauth_rejected', { reason: 'invalid_id_token' });
    throw new HttpError(401, 'ID token do Google inválido');
  }

  if (!profile?.sub) {
    logSecurityEvent('oauth_rejected', { reason: 'missing_subject' });
    throw new HttpError(502, 'Não foi possível ler o perfil do Google');
  }
  if (profile.nonce !== expectedNonce) {
    logSecurityEvent('oauth_rejected', { reason: 'invalid_nonce' });
    throw new HttpError(401, 'Falha na validação do fluxo OAuth (nonce inválido)');
  }
  const email = profile.email;
  if (profile.email_verified !== true || !email) {
    logSecurityEvent('oauth_rejected', { reason: 'email_unverified' });
    throw new HttpError(401, 'E-mail da conta Google não verificado');
  }

  const user = await prisma.user.upsert({
    where: { googleId: profile.sub },
    create: {
      googleId: profile.sub,
      name: profile.name ?? email,
      email,
      avatarUrl: profile.picture ?? null,
    },
    update: {
      name: profile.name ?? email,
      email,
      avatarUrl: profile.picture ?? null,
    },
  });

  setSessionCookie(res, user.id);
  logEvent('info', 'auth.login_success');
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
