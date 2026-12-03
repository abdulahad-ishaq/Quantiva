type LogSeverity = 'INFO' | 'WARNING' | 'ERROR';

export interface StructuredLogEntry {
  severity: LogSeverity;
  timestamp: string;
  service: string;
  component: string;
  message: string;
  [key: string]: unknown;
}

const REDACT_KEYS = new Set([
  'apikey',
  'api_key',
  'authorization',
  'token',
  'secret',
  'password',
  'gemini_api_key',
  'fred_api_key',
  'gnews_api_key',
]);

function sanitizeLogMeta(meta?: Record<string, unknown>): Record<string, unknown> {
  if (!meta) return {};
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (REDACT_KEYS.has(key.toLowerCase())) {
      clean[key] = '[REDACTED]';
      continue;
    }
    if (typeof value === 'string' && value.length > 500) {
      clean[key] = `${value.slice(0, 500)}...`;
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

export function logEvent(
  severity: LogSeverity,
  component: string,
  message: string,
  meta?: Record<string, unknown>
): void {
  const entry: StructuredLogEntry = {
    severity,
    timestamp: new Date().toISOString(),
    service: 'quantiva-api',
    component,
    message,
    ...sanitizeLogMeta(meta),
  };

  const line = JSON.stringify(entry);
  if (severity === 'ERROR') {
    console.error(line);
  } else if (severity === 'WARNING') {
    console.warn(line);
  } else {
    console.log(line);
  }
}
