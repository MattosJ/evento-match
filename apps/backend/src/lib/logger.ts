type LogLevel = 'info' | 'warn' | 'error';

const REDACTED = '[REDACTED]';
const MAX_DEPTH = 5;

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|secret|token|cookie|authorization|e-?mail|session|verifier|credential|nonce|api[-_]?key|private[-_]?key|database_url)/i;
const EXACT_SENSITIVE_KEYS = new Set(['state', 'code']);

const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

function redactString(value: string): string {
  return value
    .replace(JWT_PATTERN, REDACTED)
    .replace(BEARER_PATTERN, `Bearer ${REDACTED}`)
    .replace(EMAIL_PATTERN, REDACTED);
}

function isSensitiveKey(key: string): boolean {
  return EXACT_SENSITIVE_KEYS.has(key.toLowerCase()) || SENSITIVE_KEY_PATTERN.test(key);
}

/** Apenas metadados seguros do erro: nunca message/stack/query/valores. */
function describeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    const description: Record<string, unknown> = { name: error.name };
    const maybeCode = (error as { code?: unknown }).code;
    if (typeof maybeCode === 'string' || typeof maybeCode === 'number') {
      description.errorCode = maybeCode;
    }
    const maybeStatus = (error as { status?: unknown }).status;
    if (typeof maybeStatus === 'number') description.status = maybeStatus;
    return description;
  }
  return { name: typeof error };
}

/**
 * Prepara qualquer valor para log: redige chaves sensíveis, e-mails, JWTs e
 * Bearer tokens, achata erros em metadados seguros e evita ciclos/profundidade
 * excessiva. Nunca lança.
 */
export function sanitizeForLog(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>(),
): unknown {
  if (value === null) return null;

  const type = typeof value;
  if (type === 'string') return redactString(value as string);
  if (type === 'number' || type === 'boolean') return value;
  if (type === 'bigint') return (value as bigint).toString();
  if (type === 'undefined' || type === 'function' || type === 'symbol') return undefined;
  if (value instanceof Error) return describeError(value);
  if (value instanceof Date) return value.toISOString();
  if (depth >= MAX_DEPTH) return '[Truncated]';

  if (Array.isArray(value)) {
    if (seen.has(value)) return '[Circular]';
    seen.add(value);
    const result = value.map((item) => sanitizeForLog(item, depth + 1, seen));
    seen.delete(value);
    return result;
  }

  if (type === 'object') {
    const record = value as Record<string, unknown>;
    if (seen.has(record)) return '[Circular]';
    seen.add(record);
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(record)) {
      if (isSensitiveKey(key)) {
        result[key] = REDACTED;
        continue;
      }
      const sanitized = sanitizeForLog(entry, depth + 1, seen);
      if (sanitized !== undefined) result[key] = sanitized;
    }
    seen.delete(record);
    return result;
  }

  return undefined;
}

function write(level: LogLevel, event: string, data?: Record<string, unknown>): void {
  const payload: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    event,
  };

  if (data !== undefined) {
    const sanitized = sanitizeForLog(data);
    if (sanitized !== null && typeof sanitized === 'object' && !Array.isArray(sanitized)) {
      payload.data = sanitized;
    }
  }

  const line = JSON.stringify(payload);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export function logEvent(
  level: LogLevel,
  event: string,
  data?: Record<string, unknown>,
): void {
  write(level, event, data);
}

/** Evento de segurança sempre prefixado com `security.` e em nível warn. */
export function logSecurityEvent(event: string, data?: Record<string, unknown>): void {
  write('warn', event.startsWith('security.') ? event : `security.${event}`, data);
}

export function logError(
  event: string,
  error: unknown,
  data?: Record<string, unknown>,
): void {
  write('error', event, { ...(data ?? {}), error: describeError(error) });
}
