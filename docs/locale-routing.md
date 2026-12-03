# Locale routing and the locale cookie

How a request's language is chosen, and who may change the visitor's saved language.

## URLs

- The tenant's default locale has no prefix (`/search?…`); every other locale does (`/es/search?…`).
- `/en/…` (the default locale, prefixed) redirects to the unprefixed path.
- Locales per tenant come from `ResourceDirectory` (`enabledLocales`, `defaultLocale`), resolved in
  `src/proxy.ts`.

Routing is done by `next-i18n-router` in `src/proxy.ts`.

### Repeated locale prefix (`/es/es/…`)

`src/middlewares/repeatedLocaleMiddleware.ts` answers a path whose first two segments are the same locale with a
`301` to the path with one prefix: `/es/es/search?…` → `/es/search?…`.

**Why.** From v2.5.0 (Apr 2026) to v2.29.0 (Oct 2026) search and favorites pagination built its links from
`usePathname()`, which already holds the locale, and `LocalizedLink` added it again, so every non-default-locale
results page linked to `/es/es/search?…&page=N`. Pagination was fixed in #1110 and `LocalizedLink` no longer
prefixes an href that already starts with a locale, but Google kept the URLs: in Nov 2026, 313 of a 1,000-URL
sample of search.211md.org's Search Console 404s were `/es/es/search?…`. A 301 makes Google replace the old URL
with the real one instead of retrying a 404 for months.

**What it matches.** Only a path whose first two segments are the same code from Norse's master locale list
(`isValidLocale`, `src/payload/i18n/locales.ts`), not only the tenant's. More repeats collapse in one hop
(`/es/es/es/x` → `/es/x`). The rest of the path, the query string, the custom base path and the host are kept.

| Redirected | Not redirected |
| --- | --- |
| `/es/es/search?query=…`, `/fr/fr/favorites`, `/zh-Hans/zh-Hans/search`, `/es/es` | `/es/search`, `/es/en/search` (two locales), `/xx/xx` (not a locale), `/directories/directories` (a route), `/search` |

**Why it cannot hide a real page.** Locales are only ever the first segment, no route under
`app/(app)/[locale]/(rest)` is named after a locale code, and the `[...rest]` catch-all only renders a 404, so no
CMS page can live at `/es/es`. If a route or CMS page slug named `es`, `fr`, … is ever added, this rule would
redirect it away: remove the rule or exclude that path first.

**Why 301.** Browsers may cache a 301 indefinitely, and this response goes out before the proxy's Cache-Control
step. That is acceptable only because `/es/es/…` can never become a valid page. Use a temporary 307 for any
redirect that might need to change.

**Where it runs.** In `src/proxy.ts` after the role gate and the crawl trap (docs/bot-protection.md), before the
tenant lookup and Arcjet: a stale URL costs no CMS call, and a crawler gets the 301 instead of a bot-protection
403. Every tenant. On tenants with trailing slashes (`NEXT_PUBLIC_WITH_TRAILING_SLASHES`, e.g. MBOA) Next's own
308 that adds the slash runs before the proxy, so the chain is `/es/es/search?…` → 308 `/es/es/search/?…` → 301
`/es/search/?…`.

**Why in code, not Cloudflare.** It has tests, goes through review, and covers every tenant, locale and base path
with one rule, like the crawl trap.

**When to remove it.** When Search Console no longer reports `/{locale}/{locale}/…` URLs for any tenant (they
move to "Page with redirect", then age out within a few months). After that, any leftover hit is a plain 404.

## The `NEXT_LOCALE` cookie

An **unprefixed** path takes its language from the `NEXT_LOCALE` cookie: `/search?…` is served in English
when the cookie is missing or says the default locale, and redirected to `/es/search?…` when it says `es`.
Without a cookie, the browser's `Accept-Language` decides.

Several client navigations still push unprefixed paths (the search dialog, header links), so the cookie
must hold the language the visitor actually chose. Two places write it, nothing else:

1. **The proxy, on a document navigation** to a prefixed path: opening an `/es/…` link (typed, shared,
   bookmarked) makes Spanish the saved language. A document navigation is a `GET` with
   `Sec-Fetch-Mode: navigate`, or with no `Sec-Fetch-Mode` (older browsers).
   `keepLocaleCookieForDocumentNavigations` (`src/middlewares/localeCookieMiddleware.ts`) removes the
   cookie `next-i18n-router` writes on every other request.
2. **The language switcher**, with `POST /api/locale` (`src/app/(app)/api/locale/route.ts`), before it
   navigates. Then it pushes the target URL client-side; switching to the default locale goes straight to
   the unprefixed path (`localeSwitchHrefs`, `src/app/(app)/shared/lib/locale-switch.ts`), without the
   `/en/…` redirect. If the request fails it loads the prefixed URL as a page instead (`/en/search?…`),
   which the proxy records.

Both use `localeCookieOptions()` from `src/lib/locale-cookie.ts`. The cookie stays `HttpOnly`, so the
browser cannot write it from script.

`/api/locale` is a route handler, not a Server Action: a Server Action that sets a cookie makes Next
re-render the current page (`action-handler.js`, `isCookieRevalidated`), which on a search page is a whole
search the switcher throws away. It only checks that the locale is one Norse knows; the proxy ignores a
cookie that is not one of the tenant's locales. Cross-site requests (`Sec-Fetch-Site`) are refused.

### Why router fetches may not write it

The App Router requests locale-prefixed paths in the background. While the switcher goes from
`/es/search` to English, the Spanish page is still mounted and prefetches its `/es…` links; when those
responses wrote the cookie, it went back to `es` after the switch, and the next unprefixed navigation (a
filter click) landed in Spanish.

The router's own markers (`RSC`, `Next-Router-Prefetch`, `_rsc`) can't be used to recognise these requests:
Next strips them before the proxy runs (`FLIGHT_HEADERS` in `next/dist/server/web/adapter.js`).
`Sec-Fetch-Mode` is set by the browser, cannot be set by page scripts, and does reach the proxy.

## Keeping the language in the URL

Prefer building client navigations with the page's locale prefix, so the URL alone decides the language:
`useLocalePrefix()` (`src/app/(app)/shared/hooks/use-locale-prefix.ts`) returns `''` or `/es`. The filter
panel (`use-search-results-navigation.ts`), sort and pagination do this; `LocalizedLink` does it for links.

## Tests

- `tests/locale-cookie.test.ts`: which requests may write the cookie, `/api/locale`, and the switcher's
  URLs.
- `e2e/translations.spec.ts` › "clicking a filter after switching EN -> ES -> EN stays in English".
- `tests/locale-prefix-links.test.ts`: `LocalizedLink` and pagination render one locale prefix.
- `tests/repeated-locale-redirect.test.ts`: what the proxy redirects and what it leaves alone.
- `e2e/translations.spec.ts` › "Localized Search Pagination" and "Repeated Locale Redirect": single-prefix
  pagination links, and the 301 through the deployed app (matcher, base path, CDN), following a trailing-slash
  308 before it.
