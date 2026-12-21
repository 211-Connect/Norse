# Load shedding: load limits for people and bots

Bot bursts hit one tenant's site at a time: 150–630 requests a minute for
2–3 minutes, from a residential proxy that changes IP every few seconds and
looks like Chrome. Every request is a full server render, so a burst
saturates the 1-vCPU app instances and slows every tenant on them. Bot
protection can't recognise these clients, and a per-IP limit can't stop
them, but a limit **per tenant** stops a burst whoever sends it, and other
tenants keep working normally.

Crawlers that say who they are get limits of their own instead, on every
page and across all tenants (since the VA211 landing pages, which gave
crawlers 10,880 more pages to fetch).

All limits are enforced from the moment they are deployed (no observe
mode). Above any of them, the request gets a **429** and a small branded
"busy" page instead of a render.

| Who | In flight, per instance (memory) | Per calendar minute, all instances (Redis) | Pages |
| --- | --- | --- | --- |
| People and unnamed clients | 20 per tenant | 600 per tenant | directory pages (below) |
| Clients that send no session cookie and name no bot | none | 120 per tenant | landing pages (below) |
| Google, Bing and link previews (Facebook, WhatsApp, Slack, …) | 4 for the lane, all tenants | 300 per crawler, all tenants | every page |
| Every other named bot | 4 for the lane, all tenants | 60 per bot, all tenants | every page |

In flight is counted by an HTTP-level hook (`src/lib/load-shed/http-hook.ts`),
the minute by the proxy (`src/lib/load-shed/minute-limit.ts`).

### Landing pages

On 21 December 2026 one scraper crawled the landing pages of three tenants in
turn, 300–760 requests a minute, right after they went live. It looked like
Chrome on a Mac, changed IP all the time (mostly hosting networks) and never
sent a cookie back. CPU was at 100% on every instance for two hours. Nothing
limited it: landing pages had no limit for clients that name no bot, and
Arcjet timed out under the load and let requests through.

So each tenant has a bucket of its own for landing pages
(`loadshed:landing:<tenantId>:<minute>`), counting only clients that sent **no
`session-id` cookie** and name no bot:

- **Pages:** topic hubs (`/{topic}`), landing pages (`/{topic}/{place}`) and
  the HTML sitemap (`/sitemap`, `/sitemap/{topic}`), with or without a locale
  prefix (`isLandingPath`). By shape, so an unknown path counts too.
- **People count once.** Their first answer sets the cookie, and so does this
  limit's busy page: **Refresh** gets them through, even while the crawl goes
  on. Other busy pages set no cookie.
- **Named bots never count here**, even with their lane turned off.
- It runs in the proxy, before Arcjet and the render, so it holds when Arcjet
  does not answer.

### Bot lanes

A request whose User-Agent names a bot in the bot catalog
([bot-policy.md](/docs/bot-policy.md), `botOfUserAgent`) goes to a lane
(`botLaneOf`, `src/lib/load-shed/bot-lane.ts`) and takes nothing from the
tenant's limits, so a busy crawler gets its own 429s and can't use up what
people need. The two lanes are separate so that bots cannot crowd out Google
and Bing.

- **Denied bots use the shared lane too**: the limits run before bot
  protection, so they also cap what the 403s cost.
- **Across tenants:** a crawler gets one budget for the whole deployment,
  not one per site.
- **Link previews and AI assistants** fetching a page for a person (Slack,
  ChatGPT-User, …) are named bots, 60 a minute each. Raise
  `LOAD_SHED_BOT_MAX_PER_MINUTE` if `rate_limited` shows them often.
- **Google** reads a 429 as "slow down", but may drop URLs that answer it for
  more than a day or two. Watch `limit="bot_minute"` and
  `limit="bot_concurrency"` for `GOOGLE_CRAWLER` in the Crawler traffic widget.
- Bursts that look like Chrome are not named and count as people.

During the November bursts the concurrency limit absorbs the typical burst
(150–420 a minute); the per-minute limit only triggers for the largest
(551–631 a minute). 20 page builds at once still load a 1-CPU instance, so
several tenants bursting together can still slow it.

## Where it is configured

Environment only, per deployment (tied to server capacity, not to a
tenant's content):

| Variable | Default | `0` |
| --- | --- | --- |
| `LOAD_SHED_MAX_CONCURRENT_PER_TENANT` | `20` | turns the concurrency limit off |
| `LOAD_SHED_MAX_PER_MINUTE_PER_TENANT` | `600` | turns the per-minute limit off |
| `LOAD_SHED_LANDING_MAX_PER_MINUTE` | `120` | turns the landing-page limit off |
| `LOAD_SHED_SEARCH_ENGINE_MAX_CONCURRENT` | `4` | Google and Bing use the tenants' slots |
| `LOAD_SHED_SEARCH_ENGINE_MAX_PER_MINUTE` | `300` | Google and Bing count in the tenants' buckets |
| `LOAD_SHED_BOT_MAX_CONCURRENT` | `4` | other named bots use the tenants' slots |
| `LOAD_SHED_BOT_MAX_PER_MINUTE` | `60` | other named bots count in the tenants' buckets |

`LOAD_SHED_MAX_PER_MINUTE_PER_BOT` (600 per bot per tenant) is gone; a value
still set is ignored.

Setting a variable to `0` in the DigitalOcean dashboard is the emergency
off switch; it takes effect on the next deploy/restart. An invalid value
falls back to the default.

## Which requests are limited

**People:** `GET`/`HEAD` of the pages that build a full directory render, with or
without a locale prefix, and the custom base path stripped:

- `/search`, `/search/[id]`, `/details/original/[id]`
- the same paths as RSC navigations and prefetches (`?_rsc=`, `rsc: 1`)
- `/api/search-pins`: **concurrency limit only** (the proxy matcher skips
  `/api`, so the per-minute limit never sees it)
- `/api/v2-search`: guarded like `/api/search-pins` (concurrency limit only)

All limited paths share one concurrency bucket per tenant: a slow v2 search
holds a slot that map pins and `/search` renders also draw from. A shed v2
search shows the error card with its retry button and hotline.

Landing pages have their own per-minute limit for clients without a session
cookie ([above](#landing-pages)) and no concurrency limit for people.

Everything else (home, topics, guides, static assets, other API routes, server
actions) is not limited for people. Matching: `loadShedRouteOf` in
`src/lib/load-shed/config.ts`.

**Named bots:** `GET`/`HEAD` of every page (landing pages, hubs, guides, home,
`/sitemap`, …) and the two APIs above. Never `robots.txt`, the XML sitemaps,
`/_next`, images, fonts, any other path ending in a file name, `/admin` or
other API routes (`/api/health`): a 429 on `robots.txt` makes Google stop
crawling the whole site. Matching: `botRouteOf`.

## Architecture

```
request ──▶ http.Server 'request' event
            │  installLoadShedHook (from register(), app/all roles only)
            │  named bot (User-Agent)? key = its lane, ≥ 4 in flight
            │  else: key = tenant id from the registry, else "host:<host>", ≥ 20
            │  over? ──yes──▶ 429 busy page (Next.js never sees it)
            │  take a slot, release on res 'close'
            ▼
          Next.js ──▶ proxy.ts
            │  tenant basic config (CMS) → tenantId, name
            │  rememberTenant(host, …)
            │  named bot, any page:
            │         INCR loadshed:bot:<label>:<minute>     > 300 or 60 ──▶ 429
            │  else, landing page and no session cookie:
            │         INCR loadshed:landing:<tenantId>:<minute>  > 120       ──▶ 429
            │  else, limited page:
            │         INCR loadshed:<tenantId>:<minute>      > 600       ──▶ 429
            ▼
          page render (Arcjet, data, …)
```

Why two places:

- **Concurrency needs to know when a response is finished.** Only the HTTP
  server sees that, for every ending (normal, error, client gone). The
  proxy runs before the render and can't; releasing a slot from the page's
  `after()` would leak slots on redirects and crashes. The hook wraps
  `http.Server.prototype.emit` once per process, installed from
  `register()` in `src/instrumentation.ts` (Node runtime, `NORSE_ROLE`
  `app` or `all`). It has no dependencies and does a Map lookup per request.
- **The per-minute limit needs the tenant, Redis and a 429.** The proxy has
  all three: it already resolves the tenant per host (`getTenantBasicConfig`
  now returns `tenantId` and `name`), the proxy runs in Node in Next 16, and
  it can return any status. Pages can't return a 429 (only 401/403/404).

### Tenant registry

`src/lib/load-shed/tenant-registry.ts`: host → `{ tenantId, name, logoUrl,
primaryColor }` on `globalThis`, shared by the proxy, pages and the hook
(all in one Node process). The proxy fills `tenantId`/`name`; the app config
(`getCachedAppConfig`) fills the branding. Until a host has been seen once
after a restart, the hook keys it by host and the busy page is generic.

### Redis counter

- Keys `loadshed:<tenantId>:<epochMinute>` (people and unnamed clients),
  `loadshed:landing:<tenantId>:<epochMinute>` (landing pages) and
  `loadshed:bot:<label>:<epochMinute>` (a named bot, all tenants); `INCR` and
  `EXPIRE 70` in one `MULTI` (`cacheService.incrementInWindow`), one call per
  request.
- **Fails open**: no Redis, an error or an answer slower than 50 ms
  (`LOAD_SHED_REDIS_TIMEOUT_MS`) lets the request through.
- Once a tenant or bot is over its limit, the instance remembers it until the
  minute ends and stops asking Redis, so a burst costs one Redis call per
  instance per minute after the limit.

### The 429

- Full page loads: a static HTML page built as a string
  (`src/lib/load-shed/busy-page.ts`): tenant logo and name, "We're busy right
  now", and a **Refresh** link to the same URL (works without JavaScript).
  Generic when the tenant isn't known yet. No React render, no data fetch.
- RSC navigations and `/api/search-pins`: plain text.
- Headers: `Retry-After: 30`, `Cache-Control: no-store`,
  `X-Robots-Tag: noindex`. Served directly, never a redirect: a redirect
  costs a second request and would put the search query into another URL.

## Visibility

- Metrics (see [observability.md](/docs/observability.md)):
  `norse_load_shed_total{limit, tenant}` (`limit` is `concurrency`,
  `minute`, `landing_minute`, `bot_concurrency` or `bot_minute`) and the gauges
  `norse_load_shed_in_flight{tenant}` and
  `norse_load_shed_bots_in_flight{lane}` (`search_engine` or `bot`).
- Which bot was refused, when and on which tenant:
  `norse_requests_total{crawler, tenant, host, outcome}`, with `outcome`
  `busy` or `rate_limited`
  ([observability.md](/docs/observability.md#who-requests-what)).
- Logs: one `load_shed` warn per tenant per limit per minute, with
  `shedSinceLastLog` and the last `crawler` (not one line per request).
- Analytics ([blocked-traffic-analytics.md](/docs/blocked-traffic-analytics.md)):
  a concurrency 429 is outcome `busy`, a per-minute 429 (tenant or bot) is
  `rate_limited`. The crawler is the bot named by the User-Agent (not
  verified: this runs before bot protection), or none.

## Limits and known gaps

- No "people first" lane yet: during a burst, people on the same tenant get
  the busy page too, for the minute or seconds the burst lasts. Planned as a
  follow-up (signed visitor cookie with reserved slots).
- Guides are not limited for people or for clients that look like a browser.
- The landing-page limit only asks whether a `session-id` cookie was sent, not
  whether we issued it: a scraper that keeps cookies or makes one up is not
  limited there. Planned with the signed visitor cookie.
- The lanes trust the User-Agent: neither the hook nor the proxy can verify
  Googlebot without Arcjet. A client claiming to be Googlebot can use up
  Google's lane, but never more than that lane.
- One bot can hold all the shared lane's slots on an instance for a moment;
  its minute limit ends that.
- The busy page is in English only.

## Tests

`tests/load-shed.test.ts`: route matching and env parsing, both limiters
(including fail-open on a slow or failing Redis), the registry, the busy
page (escaping, unsafe logo URLs and colours) and the HTTP handler
(slot release on `close`, plain-text 429 for RSC and the pins API, the bot
lanes, the bot named for Busy counts). `tests/bot-policy.test.ts`: the per-bot
and landing-page minute buckets (`createMinuteLimitDecider`).
