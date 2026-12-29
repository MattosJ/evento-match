import { describe, expect, it } from 'vitest';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';

describe('google-auth-library (compatibilidade F-16)', () => {
  it('gera URL de autorização com PKCE S256, nonce e redirect configurado', () => {
    const client = new OAuth2Client(
      'client-id',
      'client-secret',
      'http://localhost:4000/api/auth/google/callback',
    );

    const url = new URL(
      client.generateAuthUrl({
        scope: ['openid', 'email', 'profile'],
        state: 'state-123',
        nonce: 'nonce-123',
        prompt: 'select_account',
        code_challenge: 'challenge-123',
        code_challenge_method: CodeChallengeMethod.S256,
      }),
    );

    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:4000/api/auth/google/callback',
    );
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('code_challenge')).toBe('challenge-123');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBe('state-123');
    expect(url.searchParams.get('nonce')).toBe('nonce-123');
    expect(url.searchParams.get('prompt')).toBe('select_account');
    expect(url.searchParams.get('scope')).toBe('openid email profile');
  });
});
