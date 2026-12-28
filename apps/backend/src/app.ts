import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { authRouter } from './auth/auth.routes';
import { env } from './env';
import { groupsRouter } from './groups/groups.routes';
import { invitesRouter } from './invites/invites.routes';
import { errorHandler } from './middleware/error';
import { createOriginCheck } from './middleware/origin-check';
import { createRateLimiters } from './middleware/rate-limit';

export function createApp(): Express {
  const app = express();
  const rateLimiters = createRateLimiters();

  app.set('trust proxy', env.TRUST_PROXY);
  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));

  // Respostas da API nunca devem ser armazenadas em cache (dados de sessão/grupo).
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(cookieParser(env.SESSION_SECRET));
  app.use('/api', rateLimiters.api);
  app.use('/api/auth/google', rateLimiters.auth);
  app.use('/api', createOriginCheck(env.WEB_ORIGIN));
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/groups', groupsRouter);
  app.use('/api/invites', invitesRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Rota não encontrada' });
  });
  app.use(errorHandler);

  return app;
}
