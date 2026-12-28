import type { NextFunction, Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from './error';

describe('errorHandler (F-14)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loga erro inesperado de forma sanitizada e responde 500 genérico', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const statusMock = vi.fn().mockReturnThis();
    const jsonMock = vi.fn().mockReturnThis();
    const res = { status: statusMock, json: jsonMock } as unknown as Response;
    const error = new Error(
      'falha com user@example.com Authorization: Bearer segredo-super-secreto',
    );

    errorHandler(
      error,
      { method: 'POST' } as Request,
      res,
      vi.fn() as NextFunction,
    );

    expect(statusMock).toHaveBeenCalledWith(500);
    expect(jsonMock).toHaveBeenCalledWith({ error: 'Erro interno do servidor' });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = errorSpy.mock.calls[0]?.[0];
    expect(typeof logged).toBe('string');
    expect(String(logged)).not.toContain('user@example.com');
    expect(String(logged)).not.toContain('segredo-super-secreto');
    const parsed = JSON.parse(String(logged)) as { event: string };
    expect(parsed.event).toBe('http.unhandled_error');
    expect(JSON.stringify(jsonMock.mock.calls)).not.toContain('falha com');
  });
});
