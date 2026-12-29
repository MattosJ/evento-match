import { describe, expect, it } from 'vitest';
import { createApp } from './app';
import { envSchema } from './env';

const baseEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/eventos_match',
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  GOOGLE_REDIRECT_URL: 'http://localhost:4000/api/auth/google/callback',
  WEB_ORIGIN: 'http://localhost:5173',
  SESSION_SECRET: 'test-session-secret-with-at-least-32-characters',
};

describe('F-15: trust proxy configurável por env (default 1)', () => {
  it('usa 1 quando TRUST_PROXY não é definido', () => {
    const parsed = envSchema.parse(baseEnv);
    expect(parsed.TRUST_PROXY).toBe(1);
    expect(createApp().get('trust proxy')).toBe(1);
  });

  it('aceita TRUST_PROXY numérico via ambiente', () => {
    expect(envSchema.parse({ ...baseEnv, TRUST_PROXY: '2' }).TRUST_PROXY).toBe(2);
    expect(envSchema.parse({ ...baseEnv, TRUST_PROXY: '0' }).TRUST_PROXY).toBe(0);
  });

  it('rejeita TRUST_PROXY inválido', () => {
    expect(() => envSchema.parse({ ...baseEnv, TRUST_PROXY: '-1' })).toThrow();
    expect(() => envSchema.parse({ ...baseEnv, TRUST_PROXY: 'abc' })).toThrow();
    expect(() => envSchema.parse({ ...baseEnv, TRUST_PROXY: '1.5' })).toThrow();
  });

  it('rejeita TRUST_PROXY alto o suficiente para confiar em toda a cadeia (bypass de rate limit)', () => {
    expect(() => envSchema.parse({ ...baseEnv, TRUST_PROXY: '6' })).toThrow();
    expect(() => envSchema.parse({ ...baseEnv, TRUST_PROXY: '99' })).toThrow();
    expect(envSchema.parse({ ...baseEnv, TRUST_PROXY: '5' }).TRUST_PROXY).toBe(5);
  });
});
