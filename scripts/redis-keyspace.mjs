#!/usr/bin/env node
/**
 * Read-only report of a Redis/Valkey keyspace, grouped by `:`-separated
 * key segments (e.g. `search_results:<tenant>:<locale>:<hash>`).
 *
 * Server: memory pressure (evictions vs expirations per minute, how long a key
 * lives before it's pushed out), hit rate, reads vs writes.
 * Per group: key count, memory, value sizes, TTL, age, time since last read,
 * keys written and never read again, and the memory those hold.
 *
 * Uses only SCAN, PTTL, MEMORY USAGE, OBJECT, INFO and CONFIG GET (optional).
 * None of them touch a key's access time, so running it doesn't skew the result.
 *
 * Usage:
 *   node scripts/redis-keyspace.mjs [--uri rediss://...] [--depth 1|2|3]
 *     [--limit 200000] [--keep-domains] [--json out.json] [--examples]
 *
 * --uri           defaults to $REDIS_URI, then $CACHE_REDIS_URI
 * --depth         how many key segments make a group (default 1 = feature)
 * --limit         stop after this many keys (a sample; default: all)
 * --keep-domains  group per host (`app_config:search.nj211.org:…`) instead of
 *                 folding hosts into `<domain>`
 * --ttls          comma-separated TTLs (seconds) the app sets, for "never read"
 *                 (default: the round values Norse uses, 60s … 30d)
 * --examples      print one example key per group
 * --fields <pfx>  also GET up to --fields-sample (default 30) keys starting with
 *                 <pfx> (e.g. search_results) and break their JSON down by field,
 *                 with gzip/brotli sizes. GET marks those few keys as read.
 */
import Redis from 'ioredis';
import { writeFileSync } from 'node:fs';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const next = args[i + 1];
  return next && !next.startsWith('--') ? next : true;
};

const uri = arg('uri', process.env.REDIS_URI || process.env.CACHE_REDIS_URI);
const depth = Number(arg('depth', 1));
const limit = Number(arg('limit', Infinity));
const keepDomains = Boolean(arg('keep-domains', false));
const jsonOut = arg('json', null);
const showExamples = Boolean(arg('examples', false));
const fieldsPrefix = arg('fields', null);
const fieldsSample = Number(arg('fields-sample', 30));
const fieldKeys = [];
// TTLs keys are written with (ONE_MINUTE … ONE_MONTH, load-shed windows: 70 s).
const knownTtls = String(
  arg(
    'ttls',
    '30,60,70,120,300,600,900,1800,3600,7200,21600,43200,86400,172800,604800,2592000',
  ),
)
  .split(',')
  .map(Number)
  .sort((a, b) => a - b);
const SCAN_COUNT = 500;
const PIPELINE_SIZE = 500;
// Idle time has ~1 s resolution and TTL/idle are read a moment apart.
const NEVER_READ_TOLERANCE_S = 3;
// Valkey/Redis LFU counter of a new key (LFU_INIT_VAL).
const LFU_INIT = 5;

if (!uri) {
  console.error('Pass --uri or set REDIS_URI / CACHE_REDIS_URI.');
  process.exit(1);
}

/** Replace segments that differ per key (hashes, ids, hosts) with a placeholder. */
function normalizeSegment(segment) {
  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      segment,
    )
  )
    return '<uuid>';
  if (/^[0-9a-f]{16,}$/i.test(segment)) return '<hash>';
  if (/^[A-Za-z0-9+/_-]{20,}={0,2}$/.test(segment) && /\d/.test(segment))
    return '<hash>';
  if (/^-?\d+(\.\d+)?$/.test(segment)) return '<n>';
  if (!keepDomains && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(segment))
    return '<domain>';
  return segment;
}

function groupOf(key) {
  const parts = key.split(':');
  const head = parts.slice(0, depth).map(normalizeSegment);
  return parts.length > depth ? `${head.join(':')}:…` : head.join(':');
}

function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  return sorted[
    Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  ];
}

function fmtBytes(n) {
  if (n == null) return '-';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}

function fmtSeconds(s) {
  if (s == null || Number.isNaN(s)) return '-';
  if (s < 0) return 'none';
  if (s < 120) return `${Math.round(s)}s`;
  if (s < 7200) return `${Math.round(s / 60)}m`;
  if (s < 172800) return `${(s / 3600).toFixed(1)}h`;
  return `${(s / 86400).toFixed(1)}d`;
}

const fmtPct = (n) => (n == null || Number.isNaN(n) ? '-' : `${n.toFixed(0)}%`);
const fmtRate = (n) =>
  n == null || Number.isNaN(n)
    ? '-'
    : n >= 100
      ? Math.round(n).toLocaleString('en-US')
      : n.toFixed(1);

/** The TTL a key was set with: the smallest known TTL not below idle + TTL left. */
const setTtlOf = (sum) =>
  knownTtls.find((v) => v >= sum - NEVER_READ_TOLERANCE_S) ?? Math.ceil(sum);

const redis = new Redis(uri, { lazyConnect: true, maxRetriesPerRequest: 2 });
await redis.connect();

const info = await redis.info('everything').catch(() => redis.info());
const infoValue = (name) =>
  info.match(new RegExp(`^${name}:(.*)$`, 'm'))?.[1]?.trim();
const infoNumber = (name) => Number(infoValue(name));

let policy = infoValue('maxmemory_policy') ?? 'unknown';
if (policy === 'unknown') {
  try {
    const [, value] = await redis.config('GET', 'maxmemory-policy');
    policy = value ?? 'unknown';
  } catch {
    // Managed services may block CONFIG; OBJECT is probed below.
  }
}

// Under an LFU policy OBJECT IDLETIME errors and OBJECT FREQ works, and vice versa.
let mode = policy.includes('lfu') ? 'freq' : 'idle';

const groups = new Map();
const getGroup = (name) => {
  let g = groups.get(name);
  if (!g) {
    g = {
      group: name,
      count: 0,
      bytes: 0,
      noTtl: 0,
      sizes: [],
      idles: [],
      freqs: [],
      ttlsLeft: [],
      setTtls: new Map(),
      neverRead: 0,
      neverReadBytes: 0,
      example: null,
    };
    groups.set(name, g);
  }
  return g;
};

let scanned = 0;
let cursor = '0';
const started = Date.now();
do {
  const [next, keys] = await redis.scan(cursor, 'COUNT', SCAN_COUNT);
  cursor = next;
  for (let i = 0; i < keys.length && scanned < limit; i += PIPELINE_SIZE) {
    const batch = keys.slice(
      i,
      Math.min(i + PIPELINE_SIZE, i + (limit - scanned)),
    );
    const pipe = redis.pipeline();
    for (const key of batch) {
      pipe.pttl(key);
      pipe.call('MEMORY', 'USAGE', key, 'SAMPLES', '0');
      pipe.object(mode === 'freq' ? 'FREQ' : 'IDLETIME', key);
    }
    const results = await pipe.exec();
    for (let k = 0; k < batch.length; k++) {
      const [[, pttl], [, rawBytes], [objErr, obj]] = results.slice(
        k * 3,
        k * 3 + 3,
      );
      if (pttl === -2) continue; // expired between SCAN and now
      if (objErr && /LFU|LRU/i.test(objErr.message)) {
        // Wrong guess about the policy: switch and keep going (this key is skipped).
        mode = mode === 'freq' ? 'idle' : 'freq';
        continue;
      }
      const key = batch[k];
      const bytes = Number(rawBytes) || 0;
      const g = getGroup(groupOf(key));
      g.count++;
      g.bytes += bytes;
      g.sizes.push(bytes);
      g.example ??= key;
      if (
        typeof fieldsPrefix === 'string' &&
        key.startsWith(fieldsPrefix) &&
        fieldKeys.length < fieldsSample
      )
        fieldKeys.push(key);
      const ttl = pttl >= 0 ? pttl / 1000 : -1;
      if (ttl < 0) g.noTtl++;

      if (mode === 'freq') {
        if (obj == null) continue;
        g.freqs.push(obj);
        if (obj <= LFU_INIT) {
          g.neverRead++;
          g.neverReadBytes += bytes;
        }
        continue;
      }
      if (obj == null) continue;
      g.idles.push(obj);
      if (ttl < 0) continue;
      // A key written with TTL T and never read has idle == age == T - TTL left,
      // so idle + TTL left lands on T, one of the TTLs the app sets. A read resets
      // idle, so the sum falls short of T. (Read within a few seconds of the
      // write still counts as unread.)
      const sum = obj + ttl;
      const setTtl = setTtlOf(sum);
      if (Math.abs(setTtl - sum) <= NEVER_READ_TOLERANCE_S) {
        g.neverRead++;
        g.neverReadBytes += bytes;
        // Exact for unread keys only, so only these vote for the group's TTL.
        g.setTtls.set(setTtl, (g.setTtls.get(setTtl) ?? 0) + 1);
      }
      g.ttlsLeft.push(ttl);
    }
    scanned += batch.length;
  }
  if (scanned % 20000 < SCAN_COUNT)
    process.stderr.write(`\rscanned ${scanned} keys…`);
} while (cursor !== '0' && scanned < limit);
const complete = cursor === '0';
process.stderr.write(
  `\rscanned ${scanned} keys in ${((Date.now() - started) / 1000).toFixed(1)}s\n`,
);

const totalBytes = [...groups.values()].reduce((s, g) => s + g.bytes, 0);
const totalNeverReadBytes = [...groups.values()].reduce(
  (s, g) => s + g.neverReadBytes,
  0,
);

const report = [...groups.values()].map((g) => {
  const num = (a, b) => a - b;
  g.sizes.sort(num);
  g.idles.sort(num);
  g.freqs.sort(num);
  // The group's TTL: voted by unread keys (exact); else the freshest key's
  // TTL left, rounded up to a known TTL.
  const voted = [...g.setTtls.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const maxTtlLeft = g.ttlsLeft.length ? Math.max(...g.ttlsLeft) : null;
  const setTtl = voted ?? (maxTtlLeft != null ? setTtlOf(maxTtlLeft) : null);
  // Age = set TTL - TTL left (keys with a different TTL fall outside 0…TTL).
  g.ages = setTtl
    ? g.ttlsLeft
        .map((t) => setTtl - t)
        .filter((a) => a >= 0)
        .sort(num)
    : [];
  const ageP90 = percentile(g.ages, 90);
  return {
    group: g.group,
    keys: g.count,
    bytes: g.bytes,
    memPct: (100 * g.bytes) / (totalBytes || 1),
    sizeP50: percentile(g.sizes, 50),
    sizeP90: percentile(g.sizes, 90),
    sizeMax: g.sizes[g.sizes.length - 1] ?? null,
    noTtl: g.noTtl,
    setTtl,
    ageP90,
    // Keys never get close to their TTL: they are evicted first.
    livesPctOfTtl: setTtl && ageP90 != null ? (100 * ageP90) / setTtl : null,
    idleP50: percentile(g.idles, 50),
    freqP50: percentile(g.freqs, 50),
    neverRead: g.neverRead,
    neverReadPct: g.count ? (100 * g.neverRead) / g.count : null,
    neverReadBytes: g.neverReadBytes,
    example: g.example,
  };
});
report.sort((a, b) => b.bytes - a.bytes);

// ── Server ────────────────────────────────────────────────────────────────
const uptime = infoNumber('uptime_in_seconds');
const perMin = (n) => (uptime > 0 ? (60 * n) / uptime : NaN);
const hits = infoNumber('keyspace_hits');
const misses = infoNumber('keyspace_misses');
const evicted = infoNumber('evicted_keys');
const expired = infoNumber('expired_keys');
const cmdCalls = (cmd) =>
  Number(info.match(new RegExp(`^cmdstat_${cmd}:calls=(\\d+)`, 'm'))?.[1] ?? 0);
const writes = ['set', 'setex', 'psetex', 'mset', 'hset', 'incr', 'incrby']
  .map(cmdCalls)
  .reduce((a, b) => a + b, 0);
const reads = ['get', 'mget', 'hget', 'hgetall']
  .map(cmdCalls)
  .reduce((a, b) => a + b, 0);
const dbKeys = Number(info.match(/^db0:keys=(\d+)/m)?.[1] ?? scanned);
const leaving = evicted + expired;
// With memory full, a key leaves on average after keys / (keys leaving per s).
const avgLifetime =
  uptime > 0 && leaving > 0 ? dbKeys / (leaving / uptime) : NaN;

console.log(
  `\nServer: valkey ${infoValue('valkey_version') ?? infoValue('redis_version') ?? '?'}, up ${fmtSeconds(uptime)}, maxmemory-policy: ${policy}, access metric: ${mode === 'freq' ? 'OBJECT FREQ (LFU)' : 'OBJECT IDLETIME'}`,
);
console.log(
  `Memory: used ${infoValue('used_memory_human')} of ${infoValue('maxmemory_human')} (${fmtPct((100 * infoNumber('used_memory')) / infoNumber('maxmemory'))}), ${dbKeys.toLocaleString('en-US')} keys, fragmentation ${infoValue('mem_fragmentation_ratio') ?? '-'}`,
);
console.log(
  `Keys leaving per minute: ${fmtRate(perMin(evicted))} evicted (memory full) vs ${fmtRate(perMin(expired))} expired (TTL) → ${fmtPct((100 * evicted) / (leaving || 1))} pushed out before their TTL`,
);
console.log(
  `Average key lifetime: ${fmtSeconds(avgLifetime)} (keys / keys leaving per second)`,
);
console.log(
  `Hit rate: ${fmtPct((100 * hits) / (hits + misses || 1))} (${fmtRate(perMin(hits))} hits, ${fmtRate(perMin(misses))} misses per minute)`,
);
if (reads || writes)
  console.log(
    `Commands per minute: ${fmtRate(perMin(reads))} reads, ${fmtRate(perMin(writes))} writes (${(reads / (writes || 1)).toFixed(1)} reads per write)`,
  );
console.log(
  `Never-read keys hold ${fmtBytes(totalNeverReadBytes)} (${fmtPct((100 * totalNeverReadBytes) / (totalBytes || 1))} of scanned memory)`,
);
console.log(
  `Keys scanned: ${scanned}${complete ? ' (all)' : ' (sample)'}, grouped by ${depth} segment(s)\n`,
);

// ── Groups ────────────────────────────────────────────────────────────────
const rows = report.map((r) => ({
  group: r.group,
  keys: r.keys,
  memory: fmtBytes(r.bytes),
  '% mem': r.memPct.toFixed(1),
  'size p50': fmtBytes(r.sizeP50),
  'size p90': fmtBytes(r.sizeP90),
  'size max': fmtBytes(r.sizeMax),
  'set TTL': fmtSeconds(r.setTtl),
  'age p90': fmtSeconds(r.ageP90),
  'age/TTL': fmtPct(r.livesPctOfTtl),
  ...(mode === 'idle'
    ? { 'idle p50': fmtSeconds(r.idleP50) }
    : { 'freq p50': r.freqP50 ?? '-' }),
  'never read': fmtPct(r.neverReadPct),
  'never-read mem': fmtBytes(r.neverReadBytes),
  ...(r.noTtl ? { 'no TTL': r.noTtl } : {}),
  ...(showExamples ? { example: r.example } : {}),
}));
console.table(rows);

console.log(`
How to read it:
  evicted vs expired  mostly evicted = the cache is full and the oldest-read keys are pushed
                      out before their TTL; mostly expired = memory is big enough.
  set TTL             the TTL the group's keys were written with (from unread keys).
  age p90, age/TTL    how old the oldest keys still in the cache are. Far below 100% means
                      keys are evicted long before their TTL: a longer TTL buys nothing.
  never read          written and not read since. Wasted writes; with memory full they also
                      push out keys that would have been read.
  never-read mem      the memory those keys hold: what shrinking or not caching them frees.
  Cacheable groups have low "never read" and low idle; wasteful ones, high "never read"
  and a large share of memory. Counters (loadshed:…) are rewritten on every hit, so
  "never read" means nothing there.`);

if (jsonOut) {
  writeFileSync(
    jsonOut,
    JSON.stringify(
      {
        policy,
        mode,
        scanned,
        complete,
        depth,
        server: {
          uptime,
          hits,
          misses,
          evicted,
          expired,
          reads,
          writes,
          dbKeys,
        },
        report,
      },
      null,
      2,
    ),
  );
  console.log(`\nWrote ${jsonOut}`);
}

if (fieldKeys.length) await fieldBreakdown(fieldKeys);

redis.disconnect();

/**
 * Bytes per JSON field over the sampled values. Arrays of objects are folded:
 * `results[].description` sums that field over every element.
 */
async function fieldBreakdown(keys) {
  const sizes = new Map();
  const add = (path, n) => sizes.set(path, (sizes.get(path) ?? 0) + n);
  const walk = (value, path, level) => {
    const n = Buffer.byteLength(JSON.stringify(value) ?? '');
    add(path || '(whole value)', n);
    if (level >= 3 || value == null || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      add(`${path}.length (sum)`, 0);
      sizes.set(
        `${path} items`,
        (sizes.get(`${path} items`) ?? 0) + value.length,
      );
      for (const item of value) walk(item, `${path}[]`, level + 1);
      return;
    }
    for (const [k, v] of Object.entries(value))
      walk(v, path ? `${path}.${k}` : k, level + 1);
  };

  let raw = 0;
  let gzip = 0;
  let brotli = 0;
  let gzipMs = 0;
  let parsed = 0;
  for (const key of keys) {
    const value = await redis.get(key);
    if (!value) continue;
    const buf = Buffer.from(value);
    raw += buf.length;
    let t = performance.now();
    gzip += gzipSync(buf, { level: 6 }).length;
    gzipMs += performance.now() - t;
    brotli += brotliCompressSync(buf, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 4 },
    }).length;
    try {
      walk(JSON.parse(value), '', 0);
      parsed++;
    } catch {
      // not JSON: sizes only
    }
  }
  if (!raw) return;

  console.log(
    `\nValue breakdown: ${parsed} of ${keys.length} sampled "${fieldsPrefix}" values, avg ${fmtBytes(raw / keys.length)} as JSON`,
  );
  console.log(
    `Compressed: gzip-6 ${fmtBytes(gzip / keys.length)} (${(raw / gzip).toFixed(1)}x, ${(gzipMs / keys.length).toFixed(1)} ms each), brotli-4 ${fmtBytes(brotli / keys.length)} (${(raw / brotli).toFixed(1)}x)\n`,
  );
  const total = sizes.get('(whole value)') || 1;
  const rows = [...sizes.entries()]
    .filter(([path]) => !path.endsWith('.length (sum)'))
    .filter(([path, n]) => path.endsWith(' items') || n / total >= 0.005)
    .sort((a, b) => b[1] - a[1])
    .map(([path, n]) =>
      path.endsWith(' items')
        ? {
            field: path,
            'avg per value': (n / parsed).toFixed(1),
            '% of value': '',
          }
        : {
            field: path,
            'avg per value': fmtBytes(n / parsed),
            '% of value': ((100 * n) / total).toFixed(1),
          },
    );
  console.table(rows);
}
