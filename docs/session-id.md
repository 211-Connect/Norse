# Session ID

Every visitor gets a random `session-id` cookie (32 hex characters). It ties
one visit together: Norse-API receives it as `x-session-id`, and the client
sends it as `session_id` in its analytics events (the `session_id` column of
the analytics CSV export). Umami counts its own sessions and does not use it.

## Where it is set

`src/proxy.ts`, through `src/middlewares/sessionIdMiddleware.ts`, just before
`i18nRouter`:

- **Cookie present** (non-empty): kept as is; nothing is written.
- **No cookie**: `ensureSessionId` mints a new ID and writes it into the
  **request's** cookies (`request.cookies.set`, which updates the `cookie`
  request header). `i18nRouter` (next-i18n-router 5.x) builds its
  `NextResponse.next` / `NextResponse.rewrite` with
  `{ request: { headers: new Headers(request.headers) } }`, so Next forwards
  the updated `cookie` header to the render (`x-middleware-override-headers`).
  `setSessionIdCookie` then puts the same ID on the response.

So on a first visit the render (`getAppConfig` → `appConfig.sessionId`), the
Norse-API calls (`getAuthHeaders` → `x-session-id`; on search and resource
calls `analyticsContextHeaders`, docs/analytics-context-headers.md) and the
`Set-Cookie` all carry one ID. Before this, the first render saw no cookie and sent none.

When `i18nRouter` answers with a redirect (e.g. `/en/…` → `/…`, or a
non-default locale detected for an unprefixed path), the cookie goes on the
redirect and the browser sends it on the next request, so only one ID is
minted.

## Cookie attributes

`Path=/`, `HttpOnly`, `Secure` in production, `SameSite=Lax`. No `Max-Age` or
`Expires`: it lasts until the browser session ends.

`Lax` (not `Strict`) so the cookie also comes along on top-level arrivals
from other sites: a Google result, a shared link, the widget. With `Strict`
each of those started a new session.

## Responses that return before it

The proxy returns early without a session cookie for: the role gate (404 or
CMS redirect), the `amp;` crawl-trap 410, the repeated-locale 301, the
`/[locale]` POST 403, an invalid `Origin` 400, the load-shedding 429 busy
page (except the landing-page limit's, below), the login-wall redirect and the search-link correction redirect. None
renders a page or calls Norse-API, and none mints an ID; the next request
that does reach `i18nRouter` mints the one ID. Arcjet decisions run later, in
the page render, and see the request's cookies.

The exception: the busy page of the landing-page limit does mint an ID and set
the cookie. That limit counts only clients without the cookie, so with it a
person gets through on Refresh
([load-shedding.md](/docs/load-shedding.md#landing-pages)).

## Returning vs new client

`returning` (`x-norse-client-returning`, blocked-traffic counters, the
`direct_search` rule) is read in the proxy **before** a new ID is written
into the request, so it still means "the client sent a `session-id`".
Server code must not treat the presence of the cookie as returning: on a
first request it is always there. The Arcjet per-visitor key
(`arcjet-page.ts`) uses the session only when the client sent it, and the
client IP otherwise (docs/bot-protection.md).

`/api/*` routes skip the proxy, so there the cookie is only what the client
sent.
