/**
 * URL sanitiser shared by the pino logger and the span exporter (privacy
 * rule 8).
 *
 * This module has no imports on purpose: `privacy-span-exporter.ts` is
 * instantiated before `registerOTel()`, and `@/lib/logger` creates its pino
 * instance (and its pino-pretty destination) as soon as it is evaluated. A
 * pino module loaded before the instrumentation is enabled cannot be patched,
 * so the app would lose `trace_id`/`span_id` on log lines and the OTLP log
 * records (N3). Keep this module dependency-free.
 */

/**
 * Drops a query string and fragment: everything from the first `?` or `#`.
 *
 * For fields known to hold a URL or path (span names, `http.target`,
 * `url.full`, …) the first `?` is always the query delimiter. Free text needs
 * `stripUrlQueries` instead, where a bare `?` can be prose.
 */
export function stripQueryAndFragment(value: string): string {
  const cut = value.search(/[?#]/);
  return cut === -1 ? value : value.slice(0, cut);
}

/**
 * Matches a whitespace-delimited token carrying a query string or fragment
 * inside free text (`message`, `stack`, …). Wider than an absolute-URL match
 * because a relative URL leaks the same search text: Next.js errors and
 * `redirect()` calls carry `/search?query=…`, and libraries build
 * `search?q=…` without a scheme.
 */
const TOKEN_WITH_QUERY = /[^\s"'<>)]*[?#][^\s"'<>]*/g;

/**
 * A bare `?` is often prose ("did it fail?"), so only drop the query of a token
 * that is URL-shaped: a `/` precedes it (`/search?…`, `https://host/a?…`) or
 * it is `key=value` shaped, which is what a bare relative reference such as
 * `search?q=…` looks like.
 */
function stripTokenQuery(token: string): string {
  const cut = token.search(/[?#]/);
  if (cut === -1) return token;
  const path = token.slice(0, cut);
  const query = token.slice(cut + 1);
  if (!path.includes('/') && !/^[^\s=&]+=/.test(query)) return token;
  return path + /\)*$/.exec(query)![0];
}

/**
 * Drops the query string and fragment from every URL in `value` — absolute or
 * relative (`/search?query=…`, `search?q=…`).
 *
 * Second barrier behind `FetchError`'s already-sanitised URL: an error raised
 * by a library, a raw `Response`, or a hand-built message can still embed a
 * complete request URL, and Loki must never receive search text, location,
 * coordinates, filters or API keys (privacy rule 8).
 */
export function stripUrlQueries(value: string): string {
  return value.replace(TOKEN_WITH_QUERY, stripTokenQuery);
}
