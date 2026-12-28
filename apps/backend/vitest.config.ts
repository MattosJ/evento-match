import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    env: {
      NODE_ENV: 'test',
      // Alvo local descartável: testes usam mocks e nunca conectam ao banco.
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/eventos_match',
      GOOGLE_CLIENT_ID: 'test-client-id',
      GOOGLE_CLIENT_SECRET: 'test-client-secret',
      GOOGLE_REDIRECT_URL: 'http://localhost:4000/api/auth/google/callback',
      WEB_ORIGIN: 'http://localhost:5173',
      SESSION_SECRET: 'test-session-secret-with-at-least-32-characters',
    },
  },
});
