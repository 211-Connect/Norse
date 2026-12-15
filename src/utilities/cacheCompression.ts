import { promisify } from 'node:util';
import { constants, gunzip, gzip } from 'node:zlib';

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

/**
 * Values at least this long (in UTF-8 bytes) are gzipped before they go to
 * Redis. Smaller ones gain little and are read on almost every request
 * (tenant, app config), so they stay plain JSON.
 */
export const COMPRESS_MIN_BYTES = 8 * 1024;

/**
 * Low level: JSON compresses well already at level 3, and a higher level
 * costs more CPU than it saves memory. Runs on the libuv thread pool.
 */
const GZIP_LEVEL = 3;

/** First two bytes of a gzip stream. JSON never starts with them. */
const isGzip = (value: Buffer) =>
  value.length >= 2 && value[0] === 0x1f && value[1] === 0x8b;

/**
 * The bytes to store for a serialized value: gzip when it is large, the
 * plain JSON otherwise. Old plain entries and new gzipped ones read the same
 * way (`decompressFromCache`), so no key has to be flushed on deploy.
 */
export async function compressForCache(
  serialized: string,
): Promise<{ value: Buffer | string; compressed: boolean }> {
  if (Buffer.byteLength(serialized) < COMPRESS_MIN_BYTES) {
    return { value: serialized, compressed: false };
  }
  const value = await gzipAsync(serialized, {
    level: GZIP_LEVEL,
    strategy: constants.Z_DEFAULT_STRATEGY,
  });
  return { value, compressed: true };
}

/** The serialized JSON of a stored value, gzipped or not. */
export async function decompressFromCache(stored: Buffer): Promise<string> {
  if (!isGzip(stored)) return stored.toString('utf8');
  return (await gunzipAsync(stored)).toString('utf8');
}
