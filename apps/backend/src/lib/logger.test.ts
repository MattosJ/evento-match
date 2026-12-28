import { afterEach, describe, expect, it, vi } from 'vitest';
import { logError, logSecurityEvent, sanitizeForLog } from './logger';

describe('logger seguro (F-14)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redige chaves sensíveis, PII e tokens em objetos aninhados', () => {
    const sanitized = sanitizeForLog({
      userEmail: 'user@example.com',
      password: 'segredo123',
      nested: {
        token: 'abc-token',
        authorization: 'Bearer xyz',
        cookie: 'eventos_session=abc',
        safe: 'ok',
      },
      note: 'contato user@example.com',
      jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.assinatura',
      list: [{ email: 'outro@example.com' }],
    });

    const text = JSON.stringify(sanitized);
    expect(text).not.toContain('user@example.com');
    expect(text).not.toContain('outro@example.com');
    expect(text).not.toContain('segredo123');
    expect(text).not.toContain('abc-token');
    expect(text).not.toContain('xyz');
    expect(text).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(sanitized).toMatchObject({ nested: { safe: 'ok' } });
  });

  it('trata ciclos e erros sem vazar mensagem/stack', () => {
    const cyclic: Record<string, unknown> = { ok: true };
    cyclic.self = cyclic;
    expect(sanitizeForLog(cyclic)).toMatchObject({ ok: true, self: '[Circular]' });

    const error = new Error('falha user@example.com token=segredo');
    const sanitizedError = sanitizeForLog(error) as Record<string, unknown>;
    expect(sanitizedError).toMatchObject({ name: 'Error' });
    expect(JSON.stringify(sanitizedError)).not.toContain('user@example.com');
    expect(JSON.stringify(sanitizedError)).not.toContain('segredo');
  });

  it('logSecurityEvent escreve JSON estruturado sem PII/segredos', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    logSecurityEvent('oauth_rejected', {
      reason: 'email_unverified',
      email: 'user@example.com',
      token: 'secret-token',
    });
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = warn.mock.calls[0]?.[0];
    expect(typeof logged).toBe('string');
    const parsed = JSON.parse(String(logged)) as {
      level: string;
      event: string;
      data: { reason: string };
    };
    expect(parsed.level).toBe('warn');
    expect(parsed.event).toBe('security.oauth_rejected');
    expect(parsed.data.reason).toBe('email_unverified');
    expect(String(logged)).not.toContain('user@example.com');
    expect(String(logged)).not.toContain('secret-token');
  });

  it('logError registra apenas metadados seguros do erro', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = Object.assign(
      new Error('SQL com user@example.com e segredo-top'),
      { code: 'P2002', status: 500 },
    );
    logError('http.unhandled_error', error, {
      method: 'POST',
      authorization: 'Bearer secreto',
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = errorSpy.mock.calls[0]?.[0];
    expect(typeof logged).toBe('string');
    expect(String(logged)).not.toContain('SQL com');
    expect(String(logged)).not.toContain('segredo-top');
    expect(String(logged)).not.toContain('secreto');
    const parsed = JSON.parse(String(logged)) as {
      event: string;
      data: { error: { name: string; errorCode: string } };
    };
    expect(parsed.event).toBe('http.unhandled_error');
    expect(parsed.data.error).toMatchObject({ name: 'Error', errorCode: 'P2002' });
  });
});
