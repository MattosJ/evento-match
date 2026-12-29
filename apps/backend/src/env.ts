import 'dotenv/config';
import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL é obrigatória'),
  GOOGLE_CLIENT_ID: z.string().min(1, 'GOOGLE_CLIENT_ID é obrigatório'),
  GOOGLE_CLIENT_SECRET: z.string().min(1, 'GOOGLE_CLIENT_SECRET é obrigatório'),
  GOOGLE_REDIRECT_URL: z.string().default('http://localhost:4000/api/auth/google/callback'),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET deve ter pelo menos 32 caracteres'),
  /**
   * F-15 — proxies reversos confiáveis (hops) para `trust proxy`. Limite alto
   * confia em toda a cadeia e permite ao cliente forjar o IP (bypass do rate
   * limit), então restringimos a cadeias realistas (máx. 5 hops).
   */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
});

export const env = envSchema.parse(process.env);
