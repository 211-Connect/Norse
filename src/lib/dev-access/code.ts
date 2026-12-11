import {
  createHash,
  createHmac,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';

import { cacheService } from '@/cacheService';

import {
  DEV_ACCESS_CODE_MAX_ATTEMPTS,
  DEV_ACCESS_CODE_TTL_SECONDS,
} from './config';

/**
 * Emailed codes, kept in Redis (the shared cache, db 0) as an HMAC only, one
 * per host and address: asking again replaces the code. A code works once,
 * for `DEV_ACCESS_CODE_TTL_SECONDS`. After `DEV_ACCESS_CODE_MAX_ATTEMPTS`
 * wrong guesses no code works until the count expires: a new code does not
 * reset it, so asking again buys no extra guesses.
 */

export type CodeCheck = 'ok' | 'invalid' | 'too_many_attempts';

/** The store the functions use; injected in tests. */
export interface CodeStore {
  set(key: string, value: string, ttl: number): Promise<void>;
  get(key: string): Promise<string | null>;
  del(key: string): Promise<void>;
  incrementWithTtl(key: string, ttl: number): Promise<number | null>;
}

/** A short SHA-256 of an address or IP: Redis keys never hold it in clear. */
export const hashKey = (value: string) =>
  createHash('sha256').update(value).digest('hex').slice(0, 32);

const codeKey = (host: string, email: string) =>
  `dev_access:code:${host}:${hashKey(email)}`;

const attemptsKey = (host: string, email: string) =>
  `${codeKey(host, email)}:attempts`;

const hashCode = (secret: string, host: string, email: string, code: string) =>
  createHmac('sha256', secret)
    .update(`code:${host}:${email}:${code}`)
    .digest('base64url');

/** Six digits, leading zeros kept. */
export function createDevAccessCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export async function storeDevAccessCode(
  args: { host: string; email: string; code: string; secret: string },
  store: CodeStore = cacheService,
): Promise<void> {
  const { host, email, code, secret } = args;
  await store.set(
    codeKey(host, email),
    hashCode(secret, host, email, code),
    DEV_ACCESS_CODE_TTL_SECONDS,
  );
}

export async function checkDevAccessCode(
  args: { host: string; email: string; code: string; secret: string },
  store: CodeStore = cacheService,
): Promise<CodeCheck> {
  const { host, email, code, secret } = args;
  const stored = await store.get(codeKey(host, email));
  if (!stored) return 'invalid';

  const attempts = await store.incrementWithTtl(
    attemptsKey(host, email),
    DEV_ACCESS_CODE_TTL_SECONDS,
  );
  if (attempts === null || attempts > DEV_ACCESS_CODE_MAX_ATTEMPTS) {
    return 'too_many_attempts';
  }

  const expected = Buffer.from(stored);
  const received = Buffer.from(hashCode(secret, host, email, code.trim()));
  if (
    expected.length !== received.length ||
    !timingSafeEqual(expected, received)
  ) {
    return 'invalid';
  }

  await store.del(codeKey(host, email));
  await store.del(attemptsKey(host, email));
  return 'ok';
}
