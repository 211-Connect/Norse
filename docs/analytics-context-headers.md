# Analytics context headers

Norse-API writes the `search` and `resource_fetch` analytics events (P025
Analytics V2). Some fields of those events only Norse knows: who the visitor
is, where they came from, and whether Arcjet thinks they are a bot. Norse
sends them as request headers on every search and resource call (ISS-2922).
Norse-API trusts them only when the gateway marks the call as Norse's
(`x-connect211-consumer: norse-web`, ISS-2921); for any other caller they are
ignored.

## The headers

| Header            | Value                                                                                                   | Event field    |
| ----------------- | ------------------------------------------------------------------------------------------------------- | -------------- |
| `x-session-id`    | The `session-id` cookie (docs/session-id.md), without the user's token                                  | `sessionId`    |
| `x-surface`       | `widget` when the page URL has a `widgetId`, else `website`                                             | `surface`      |
| `x-widget-id`     | `widgetId` of the page URL, trimmed, left out over 128 characters; always percent-encoded (below) | `widgetId`     |
| `x-website-id`    | The tenant's main Umami website (`tenants.analytics.umamiWebsiteId`), the one Norse pages report to     | `websiteId`    |
| `x-utm-source`    | `utm_source` of the page URL, trimmed, at most 100 characters; always percent-encoded (below)   | `utmSource`    |
| `x-referrer-host` | Host of the page request's `Referer` when it is another site; never a path                              | `referrerHost` |
| `x-bot-verdict`   | Arcjet's verdict, on enforced hosts only (below)                                                        | `botVerdict`   |
| `x-user-coords`   | The visitor's own position, `longitude,latitude` rounded to 2 decimals (below); search calls only       | `userPlace`    |

A header with no value is left out; Norse-API stores `null`.

They go on `GET /search` (v1), `GET /v2/search` (below) and `GET /resource/:id`
(and by original id),
next to the `nav-from` headers (docs/nav-from.md: `x-search-id`, `x-rank`, and
on a resource page view `x-entry`). Not on batch resource
calls (favourites, printable directories), which are not resource opens.

## Encoding of `x-utm-source` and `x-widget-id`

`utm_source` is free text anyone can type into a URL: non-ASCII letters,
`%`, even `\r\n`. It is always sent percent-encoded (`encodeURIComponent`),
both from the proxy to the render (`x-norse-utm-source`) and from Norse to
Norse-API (`x-utm-source`), so any value is safe in a header and the receiver
never has to guess whether a value was encoded. **Norse-API must decode it**
(`decodeURIComponent`) before storing it, and treat a value that fails to
decode as `null`. `sms` stays `sms`; `café` is sent as `caf%C3%A9`; `50%off` as
`50%25off`. `widgetId` is typed into the URL the same way and is sent and
decoded the same way (`x-norse-widget-id`, `x-widget-id`, ISS-3184).

## Search cache

The headers differ per visitor, so they are added in `findResourcesOrigin`,
which runs only on a Redis miss, and never go into the cache key
(`search_results:${tenantId}:${locale}:…`). A cache hit sends nothing to
Norse-API; Norse posts its `search` event itself, with the same values
(`analyticsVisitorContext`, [analytics-events.md](analytics-events.md)).

## Where the values come from

`src/proxy.ts`, through `src/lib/analytics-context/context.ts`, reads the
request before `i18nRouter` and forwards four request headers to the render:
`x-norse-surface`, `x-norse-widget-id`, `x-norse-utm-source` and
`x-norse-referrer-host`. It always
removes client-sent ones first, so the render can trust them. The proxy sees
the real URL and `Referer` of every page request, client-side navigations
included.

- **Referrer.** A client-side navigation's `Referer` is the page it left, on
  the same host, so it gives none. The tenant's own host matches with or
  without `www.`. Browsers send only the origin across sites
  (`strict-origin-when-cross-origin`), which is all we keep.
- **utm_source.** Norse carries `utm_source` into later search URLs
  (`useNavigateClassicSearch`), so later searches in the visit keep it.
- **Surface.** Every search whose URL has `widgetId` is `widget`, with that id:
  the arrival from a widget, and its later pages, filters and radius, which keep
  the parameter. A new search from the search dialog drops it and is `website`.
  To count arrivals, take `widget` searches with no `parentRequestId`. A widget
  set up without an id opens the page without `widgetId`, so it is `website`.

`analyticsContextHeaders(tenantId, locale)` in
`src/lib/analytics-context/context-headers.ts` builds the headers in the
render: the forwarded values, the session cookie, the app config's Umami
website (only when the page's tenant is the one being called for) and the
verdict. Outside a request (warm-up jobs) it returns nothing, and it never
throws.

### v2 searches (ISS-3146)

A v2 search page asks Norse-API from two places:

- **Server render** (a full page load, `fetchV2Server` in
  `src/app/(app)/features/search/v2/v2-server.ts`): the same headers as v1,
  plus `x-user-coords` and the nav-from headers.
- **Browser** (every change after the first load: an answered question, a
  need tab, a filter, "load more"), through Norse's `/api/v2-search` route
  (`v2-search-handler.ts`). The proxy does not run on `/api` routes, so the
  route builds the context itself: the session and `user-coords` cookies,
  and surface, widget id and `utm_source` from the calling page's URL, which a
  same-origin `fetch` sends as `Referer` (`pageCallContextOf`). There is no
  referring site, as on any navigation inside the site. On an enforced host
  the route passes on the verdict of its own Arcjet decision
  (`routeBotDecision`): React `cache` keeps nothing in a route handler.

The browser calls the route for more than the results on screen: a prefetch
on the search landing, the crisis check of typed text, the needs-free search
behind the need labels, finding the page of a map pin. Only a call the page
marks with `x-norse-search: visitor` (`fetchV2(…, { visitor: true })`: the
results list and its loaded pages) gets the context. The others go without
`x-surface`, so Norse-API treats them as Norse's own jobs and records no
event.

Every marked call records a search, so the page makes one only for a search the
visitor made (`v2SearchQueryOptions`, `v2-showing.ts`):

- react-query does not call the search on screen again by itself, however old
  its answer (it would when another component mounts). Opened again later, after
  a minute (`V2_PAGE_FRESH_MS`), it is a new search.
- A marked call is not cancelled when its component unmounts: Norse-API records
  it anyway, and a remounted component takes its answer.
- The server render records nothing with an answered `urgency` in the URL
  (`serverRecordsSearch`): on a shared link the browser drops it and searches
  again. The browser makes the recorded call.
- The browser waits one render before a search whose parameters may still change
  (`useSearchSettled`).
- The age of the server's answer counts from when the browser first saw it
  (`seedSeenAt`), not from the server's clock.
- Pages loaded to show a map pin's result in the list are not marked: the
  visitor asked for no page (`loadThroughForPin`).
- An answer fetched for nobody (`background`) is shown at once and fetched again
  as the visitor's search.

Results held back until a place is given (`requireUserLocation`) are
not marked. The route relays `x-search-id` only for a marked call that
carried the context: any other answer has no recorded search behind it.

## Bot verdict

`x-bot-verdict` is set only on hosts in `ARCJET_ENFORCED_HOSTS`. There the
page awaits the Arcjet decision before it fetches anything
(`protectPage`, docs/bot-protection.md), and `arcjet-page.ts` stores the
verdict for the request (`src/lib/analytics-context/bot-verdict.ts`, React
`cache`). On an observe-only host the decision runs in `after()`, once the
search has already been sent, so there is no verdict and the header is left
out (`botVerdict: null`).

| Value       | Arcjet conclusion                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------- |
| `allow`     | `ALLOW` with no allowed crawler (`ARCJET_SIGNALS`, a browser that passed the checks, is not a crawler) |
| `bot`       | `ALLOW` of a crawler the tenant's bot policy allows, such as Googlebot (docs/bot-policy.md)          |
| `challenge` | `CHALLENGE`                                                                                           |
| `error`     | `ERROR` or `THREW`: no decision, served anyway (fail open)                                            |
| left out    | `SKIPPED` (no `ARCJET_KEY`), `NO_CLIENT_IP`, the e2e bypass, observe-only hosts                       |

A denied request (`DENY`) gets a 403 and never reaches a search. Reports that
count people filter on `botVerdict = 'allow'`, or on not `bot` where the
verdict is `null`.

## Visitor position

`x-user-coords` (ISS-2945) is where the visitor is, not where they search.
Norse-API reverse-geocodes it to the event's `userPlace` and never stores the
point.

- **Cookie.** The browser stores the position, rounded to 2 decimals (about
  1 km), in the `user-coords` cookie as `longitude_latitude` (a comma is not
  allowed in a cookie): `Path=/`, `SameSite=Lax`, one year. It is set when the
  search dialog or the "Use my location" button gets a position (the
  visitor's consent) and cleared when the browser denies it; a timeout keeps
  the last one (`src/lib/analytics-context/user-coords-client.ts`).
- **Page load.** `UserCoordsSync`, in the app providers so it runs on every
  page (v2 search pages have no search dialog, ISS-3146), checks the
  geolocation permission: allowed renews the position without a prompt,
  anything else clears the cookie. Location turned off on an open page is
  noticed on the next load; browsers without the Permissions API are not
  checked.
- **Header.** `userCoordsHeaders()` in `context-headers.ts` lets the cookie
  through only when it is two numbers (it is user-controlled; Norse-API
  checks the range and rounds again) and sends it only on searches
  (`GET /search`, and `GET /v2/search` for a search the visitor sees), never
  on resource calls and never in the cache key. The first search of a first
  visit has none: the cookie is written in the browser, after that render.
- **Cache hits.** A search served from Norse's cache makes no Norse-API search
  call, so the cookie goes in the cache-hit `search` event as
  `userCoordinates` instead (`analyticsVisitorContext`, same format check;
  `docs/analytics-events.md`, ISS-3169).

## Tests

`tests/analytics-context.test.ts`: surface, `widgetId`, `utm_source`, referrer, what the
proxy forwards and removes, and the verdict mapping.
`tests/user-coords.test.ts`: the cookie, the header value and the permission
check.
