import pino from 'pino';

import { stripUrlQueries } from './url-privacy';

export { stripUrlQueries };

const isDev = process.env.NODE_ENV === 'development';

// typeof window === 'undefined' is statically evaluated by bundlers:
// - On the server it's true  → full pino with serializers; pretty stream in dev
// - In the browser bundle it's false → pino/browser (routes to console.*), no stream
const isServer = typeof window === 'undefined';

// pino.transport() spawns a worker thread and breaks Next.js module resolution.
// Importing pino-pretty directly and calling it as a stream is synchronous (same
// thread) and works correctly inside Next.js dev server.
//
// require() is available in CJS (Next.js compiled server code) but not in native
// ESM (e.g. the payload CLI). `typeof require` returns 'undefined' in ESM without
// throwing, so this guard makes the stream optional when require is unavailable.
const stream =
  isServer && isDev && typeof require === 'function'
    ? require('pino-pretty')({
        colorize: true,
        translateTime: 'SYS:HH:MM:ss.l',
        ignore: 'pid,hostname,env',
        messageKey: 'msg',
        errorLikeObjectKeys: ['err', 'error'],
      })
    : undefined;

// NEXT_PUBLIC_LOG_LEVEL is used in all environments:
// - Server / Edge: still readable as a regular env var (Node.js sees all vars)
// - Browser: inlined at build time by Next.js (only NEXT_PUBLIC_* vars are bundled)
const logLevel =
  process.env.NEXT_PUBLIC_LOG_LEVEL ?? (isDev ? 'debug' : 'info');

function sanitizeTextField(value: unknown): unknown {
  return typeof value === 'string' ? stripUrlQueries(value) : value;
}

/**
 * `pino.stdSerializers.err` plus URL sanitisation for every field an error can
 * carry: `message`, `stack`, `url` and `response.url`.
 */
function errorSerializer(error: unknown): unknown {
  const serialized =
    error instanceof Error
      ? (pino.stdSerializers.err(error) as Record<string, unknown>)
      : error;

  if (!serialized || typeof serialized !== 'object') {
    return serialized;
  }

  const out: Record<string, unknown> = {
    ...(serialized as Record<string, unknown>),
  };
  for (const key of ['message', 'stack', 'url']) {
    out[key] = sanitizeTextField(out[key]);
  }

  const response = out.response;
  if (response && typeof response === 'object') {
    const sanitizedResponse: Record<string, unknown> = {
      ...(response as Record<string, unknown>),
    };
    sanitizedResponse.url = sanitizeTextField(sanitizedResponse.url);
    out.response = sanitizedResponse;
  }

  return out;
}

const loggerOptions: pino.LoggerOptions = {
  level: logLevel,
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
  ...(isServer && {
    serializers: {
      err: errorSerializer,
      error: errorSerializer,
    },
    base: { env: process.env.NODE_ENV },
  }),
};

let logger: pino.Logger = pino(loggerOptions, stream);

/**
 * Test-only seam: rebuilds the singleton logger on another destination so a
 * test can assert the serialized line (serializers included) instead of
 * writing to stdout. Call it before importing modules that call
 * `createLogger`, because those keep a child of the logger that exists then.
 */
export function setLogDestination(
  destination?: pino.DestinationStream,
): Logger {
  logger = pino(loggerOptions, destination ?? stream);
  return logger;
}

/**
 * The server logger type. Consumers annotate with this name instead of a
 * structural type derived from `createLogger`, so the contract lives here.
 */
export type Logger = pino.Logger;

export function createLogger(module: string): Logger {
  return logger.child({ module });
}
