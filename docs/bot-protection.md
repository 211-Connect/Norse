# Bot protection (Arcjet)

Arcjet decides, for each request to a page that serves directory data,
whether the client is a bot we do not want. On an **enforced** host a denied
request gets a `403` and the branded page in
`src/app/(app)/[locale]/(rest)/forbidden.tsx`; on any other host the denial
is only logged and the page is served. Search engines, link previews,
monitors, and AI assistants fetching a page for a person are allowed
(ISS-1728, ISS-2305).

## Where it is configured

Only in environment variables on the DigitalOcean App Platform apps, never in
Payload. Every tenant gets the same protection: there is deliberately no
per-tenant setting, so the rollout does not depend on CMS changes.

| Variable | Default | Effect |
| --- | --- | --- |
| `ARCJET_KEY` | unset | Unset: Arcjet is off everywhere (`SKIPPED`, no call). |
| `ARCJET_ENFORCED_HOSTS` | unset | Comma list of hosts, or `*` for all. Unset or empty: nothing is enforced (log-only everywhere). This is the kill switch. |
| `ARCJET_UNENFORCED_HOSTS` | unset | Hosts never enforced, also under `*`. Wins over `ARCJET_ENFORCED_HOSTS`. |
| `ARCJET_TIMEOUT_MS` | `500` | Decide API timeout. On timeout the request is served (fail open). |
| `ARCJET_RATE_LIMIT_PER_MINUTE` | `60` | Requests one client IP may make to covered pages per sliding minute. `0` removes the rate-limit rule. |
| `ARCJET_LOG_LEVEL` | `info` | SDK log level. `debug` only for a short diagnostic window. |
| `ARCJET_E2E_BYPASS_TOKEN` | unset | Shared secret for our e2e suite (see "E2E bypass"). Unset or shorter than 32 characters: no bypass. Production apps, and the dev apps for the dev access gate ([dev-access-gate.md](/docs/dev-access-gate.md)). |

Host matching uses the `host` header only, case-insensitive, without port or
trailing dot. `x-forwarded-host` is ignored.

| App | Use |
| --- | --- |
| `norse2-prod-search` | Shared production app (all tenants except MBOA) |
| `norse2-prod-search-mboa` | MBOA production app |
| `norse-dev-search`, `norse-dev-search-mboa` | Development apps. Keep `ARCJET_ENFORCED_HOSTS` unset here: e2e runs against these hosts on every push without the bypass (see "Tests"). |

To change a variable: DigitalOcean console → the app → **Settings** →
`norse-app` → **Environment Variables**, scope **Run time** → Save. App Platform
redeploys the app; the change is live after the redeploy, a few minutes.

## Architecture

```
page.tsx / generateMetadata
  └ protectPage(path)            src/lib/arcjet-page.ts  (React cache: one decision per request)
      ├ isEnforcedHost             enforcement.ts
      ├ enforced:     await arcjetProtect → denied → forbidden() → 403 + forbidden.tsx
      └ not enforced: after(arcjetProtect)  (after the response; logs and counts only)

server action (print)
  └ protectAction({ route: 'print', path })   same decision, method POST, route rules

src/proxy.ts                      sets x-norse-req-method / -client-headers /
                                  -client-returning / -query-keys (always overwritten)
prepare(path, route)              buildArcjetRequest (request.ts): path, method,
                                  client headers, aj_signals cookie only
arcjet.protect span               src/lib/arcjet-page.ts
  ├ BurstDetector.record(host)      decision-sampling.ts
  ├ arcjetProtect                   src/lib/arcjet/index.ts
  │   ├ isMboaWithoutClientIp → ipSrc   client-ip.ts
  │   ├ arcjetClientFor: per-IP rate limit client, or none for MBOA ipSrc
  │   └ client[.withRule(routeRules)].protect(request, { correlationId, metadata })
  ├ span attributes, metrics        telemetry/arcjet.ts
  └ arcjet_decision record          decision-record.ts → telemetry/arcjet-decision-log.ts (OTel Logs only)
```

- **Where it runs.** `protectPage(path)` is awaited at the top of each page
  that serves directory data, before any fetch and before anything streams,
  and also in that page's `generateMetadata` when it fetches directory data.
  It does not run in `src/proxy.ts`: Arcjet recommends calls in the route, and
  a middleware call would also run (and bill) on every RSC navigation and
  prefetch. React `cache` makes the page and `generateMetadata` share one
  decision.
- **Only enforced hosts wait for Arcjet.** On an enforced host the page
  waits for the decision (up to `ARCJET_TIMEOUT_MS`) so it can answer `403`.
  On every other host a denial cannot change the response, so the decision
  runs in `after()`, once the response is sent: it still writes its
  `arcjet_decision` record and the per-crawler counts, but adds no
  latency. Awaiting it everywhere, as v2.30.0 did, put up to 500 ms on every
  observe-only page view and held renders open under load.
- **Covered routes:** `/[locale]/search`, `/[locale]/search/[id]`,
  `/[locale]/details/original/[original_id]`, `/[locale]/favorites/[id]`; the
  route handlers `/api/search-pins`, `/api/v2-search`, `/api/resource-titles`
  and `POST /api/share/[tenantId]` (through
  `isRouteDenied`; a JSON `403`); and the server actions that return directory
  data or call the ML service (through `protectAction`). The full list, and
  the tenant, login and limit checks that run before Arcjet, are in
  [public-endpoint-protection.md](/docs/public-endpoint-protection.md).
  Autocomplete, geocoding and map outlines are left out on purpose, see there.
- **The 403 is real only before streaming.** Do not move the call below a
  `<Suspense>` boundary or into a segment with `loading.tsx`: the status
  becomes `200`. `forbidden()` needs `experimental.authInterrupts` in
  `next.config.js`.
- **Rules.** One global rule set for every host; per-host enforcement
  (`ARCJET_ENFORCED_HOSTS`) decides only whether a denial is a 403 or only
  logged. A LIVE rule therefore stays log-only on an observe-only host.

  | Name (`rule` label) | Where | Mode | What it denies |
  | --- | --- | --- | --- |
  | `rate_limit` | Arcjet `slidingWindow` (`rules.ts`) | `LIVE` | more than `ARCJET_RATE_LIMIT_PER_MINUTE` (60) requests per client IP per 60 s (below) |
  | `bot` | Arcjet `detectBot` (`rules.ts`) names the bot; the tenant's bot policy (`src/lib/arcjet/bot-policy.ts`) decides | `LIVE` | every bot the tenant's bot policy denies ([bot-policy.md](/docs/bot-policy.md)) |
  | `no_ua` | Arcjet `filter` (`rules.ts`) | `LIVE` | requests with no `User-Agent` (`NO_USER_AGENT_FILTER`, ISS-1744). Denied locally, without a Decide API call |
  | `shield` | Arcjet `shield` (`rules.ts`) | `DRY_RUN` | attack patterns (injection-style payloads) |
  | `spoofed_bot` | code (`rule-results.ts`) | `DRY_RUN` | a bot whose IP does not match the bot it claims to be (`reason.spoofed`) |
  | `direct_search` | code (`rule-results.ts`) | `DRY_RUN` | `GET` on the `search` route with a query, `sec-fetch-site: none`, no referer, no session cookie, no allowed bot |
  | `hosting_browser` | code (`rule-results.ts`) | `DRY_RUN` | a hosting-network IP that is not a relay, sends `sec-fetch-mode`, no allowed bot (Arcjet's recommended rule) |
  | `print_rate_limit` | Arcjet `slidingWindow`, print only | `DRY_RUN` | see "Print action" |

  **Bot policy** ([bot-policy.md](/docs/bot-policy.md)). `detectBot`
  allows every Arcjet category (`ARCJET_DETECT_BOT_ALLOW`), so it only names
  the bots. `applyBotPolicy` then checks each named label against the
  tenant's policy (Site → SEO Settings → Bots and crawlers, or the default)
  and denies the request when any label is denied. Arcjet's own denials
  (`UNKNOWN_BOT`, labels in no category) are decided the same way, so a
  tenant may allow them. The policy matches the user agent; `spoofed_bot` is
  what checks that the IP belongs to that bot. robots.txt is built from the
  same policy, so the two agree.

  **Code rules.** `rule-results.ts` evaluates them after the decision. They
  exist because an Arcjet SDK `filter` cannot use `ip.src.*`: the SDK
  evaluates filters locally, before the Decide API call, so the expression
  is `undeterminedExpressions` and the rule allows (seen on every request in
  production, 2026-12-01). Arcjet also never receives the query string or
  the session cookie. A code rule in `LIVE` denies like an Arcjet rule, with
  `reasonType` `FILTER`. Modes: `CODE_RULE_MODES`. They do not run on an
  `ERROR` decision. `hosting_browser` does not run for MBOA internal traffic
  (`ipSrc`), and is `undetermined` when an allowed decision has no IP
  details. The mn.gov proxy (Azure) is never the IP evaluated: it is in
  `ARCJET_PROXIES`, so Arcjet evaluates the visitor's IP behind it.

  **Known false positives.** `hosting_browser`: people on VPNs or cloud
  desktops. `direct_search`: a search link opened from an email or SMS app
  (no referer, `sec-fetch-site: none`, often no cookie); its human-hint
  check (below) cannot see these, by construction.

  **Promoting a rule to `LIVE`.** Change its mode (`rules.ts` or
  `CODE_RULE_MODES`) only when, over at least 72 hours of
  `norse_arcjet_rule_results_total`:
  - `undetermined` + `error` are under 1% of the rule's evaluations (alert
    `NorseArcjetRuleUndetermined`);
  - matches with `human_hint` other than `none` are under 1% of its matches
    (Grafana "Bot rules / Arcjet");
  - the example records (`rule_results` in `arcjet_decision`) show no real
    visitors.
- **Per-IP rate limit** (`slidingWindow`, `LIVE`): at most
  `ARCJET_RATE_LIMIT_PER_MINUTE` (60) requests per client IP in any 60
  seconds, keyed by Arcjet's default fingerprint (`ip.src`, resolved through
  the proxies below). Counted by Arcjet's Decide API in the same call as the
  bot check, so it adds no request. On an enforced host a client over the
  limit gets the 403 (`reasonType` `RATE_LIMIT`), and the SDK caches the
  denial locally for the TTL Arcjet returns, so its next requests are denied
  without a call. On an observe-only host it is only logged.
  There is no exemption for allowed crawlers: they spread their requests over
  many IPs. It stops single-IP crawlers, not rotating residential proxies,
  which change IP every few seconds. MBOA internal traffic (State
  of Minnesota network behind the mn.gov proxy) is never rate limited: its
  `ipSrc` is the proxy's private hop, shared by every State visitor, so it
  goes through a second Arcjet client with the same bot rules and no rate
  limit (`arcjetClientFor`). With no usable hop at all it skips Arcjet
  entirely (`NO_CLIENT_IP`). MBOA visitors on the public internet have their
  own IP and are limited like everyone else.
- **Rules per route** (`routeRules(route)`, added with `withRule` on top of
  either base client, one client per route built once):

  | Route | Extra rules |
  | --- | --- |
  | `search`, `resource`, `details`, `pins` | none |
  | `print` | no extra bot rule: `applyBotPolicy` allows only bots the tenant allows that are also in `CATEGORY:SEARCH_ENGINE` or `CATEGORY:PREVIEW` (plus `ARCJET_SIGNALS` while observed; `PRINT_ARCJET_CATEGORIES`); `slidingWindow` `DRY_RUN`, 20 per 10 minutes per `norse_visitor` |

- **Rule results** (`rule-results.ts`). Arcjet rules carry no custom ID, so
  their results are named by reason type (a filter by its expression). A
  failed rule's error reason does not say which rule failed: it is reported
  as `unknown`. Only `match`, `undetermined` and `error` are reported:
  - `norse_arcjet_rule_results_total{rule, mode, outcome, conclusion,
    enforced, host, human_hint}`: one sample per result. `conclusion` is the
    decision's, so a match on an already denied request can be told from one
    that would add a denial. `human_hint` is the evidence that the client is
    a person: `signals` (`aj_signals` cookie), `returning` (session cookie),
    `same_origin` (navigation inside the site), else `none`.
  - `rule_results` on the `arcjet_decision` record, `rule:mode:outcome`
    comma-joined; DRY_RUN matches and undetermined or failed rules also get
    example records (20 per minute per route, rule and outcome).
- **Advanced Signals.** Set the repository Actions variable
  `NEXT_PUBLIC_ARCJET_SCRIPT_URL` (the URL from the Arcjet dashboard, e.g.
  `https://signals-cdn.arcjet.com/aj-sig.js`) for the **build** of both
  DigitalOcean apps (multi-tenant and MBOA): it is inlined at build time. The
  shared deploy workflow passes it only to the public-app image build, where
  the Dockerfile bakes it into the Next.js bundle. Changing the variable alone
  does not trigger a build; dispatch the development workflow or wait for the
  next deployment. The CSP (`ARCJET_SIGNALS_CSP` in `src/lib/arcjet/request.ts`, used by
  `src/lib/security/content-security-policy.ts`) allows
  `https://signals-cdn.arcjet.com` and `'wasm-unsafe-eval'` in `script-src`,
  `https://signals-cdn.arcjet.com` and `https://signals.arcjet.com` in
  `connect-src`, and `https://signals-cdn.arcjet.com` in `frame-src`.
  `detectBot` reads the `aj_signals` cookie and denies with `ARCJET_SIGNALS`
  when the signals look automated (a missing cookie alone is not a denial).
  `localhost` and `therc.vdh.virginia.gov` enforce that CSP. Every other host
  gets it as `Content-Security-Policy-Report-Only`, with no report collector:
  violations show only in the browser console.
  `ARCJET_SIGNALS` is allowed by every preset for now (`OBSERVED_BOTS`
  in `src/lib/bot-policy/catalog-data.ts`), so such requests show in
  `allowed_bots` without being blocked; change that once the data shows few
  false positives. A tenant can still deny it in its bot policy. Coverage per host: `aj_signals_present` on
  `norse_arcjet_decisions_total` and on the record.
  **`allowed_bots` does not show the verdict.** In production (Dec 2026)
  `ARCJET_SIGNALS` appeared in `allowed_bots` on every request that carried
  the cookie, the Arizona print loop included, so its presence there tells
  nothing. The verdict is Arcjet's bot identity (SDK 1.16+): `bot_kind=AUTOMATION`
  with `bot_evidence=FINGERPRINT` on the record, counted exactly in
  `norse_arcjet_bot_identities_total{kind="AUTOMATION",evidence="FINGERPRINT"}`.
  Read that before deciding to stop allowing `ARCJET_SIGNALS`. The token lives
  about 15 minutes; whether it is bound to the IP or browser is not documented
  (open question 8). Ask Arcjet about the
  data-retention and data-sent options before turning it on everywhere.
- **Client IP** (`src/lib/arcjet/client-ip.ts`): the SDK resolves it through
  `cloudflare()` and `MBOA_PROXY_IP`. MBOA internal traffic (only private hops
  behind the mn.gov proxy) gets `ipSrc` set to the hop that proxy appended;
  see [architecture.md](/docs/architecture.md#mboa--a-specific-tenant-deployment).
- **Fail open.** A missing key, an SDK error or a timeout never blocks a
  request.
- **Cost.** Every request to a covered page is one Arcjet decision request,
  enforced or not, so usage counts from the observe-only stage onward.
  Enforcing a host also adds the Arcjet wait to every page view on it,
  real people included: enforce hosts a few at a time and watch their
  latency.

### What Arcjet receives

`buildArcjetRequest` (`src/lib/arcjet/request.ts`) replaces `request()` from
`@arcjet/next`, which sent no path or method, our response headers
(`set-cookie`, `x-middleware-set-cookie`, `x-frame-options`) and every cookie.

| Field | Value |
| --- | --- |
| `method` | `x-norse-req-method` from the proxy (`GET` for a page render, `POST` for a server action) |
| `url` | the path only, e.g. `/en/search/123`; never the query string (crisis searches, coordinates). With no `nextUrl` the SDK sets `query` to `""` |
| `headers` | only the names the client sent (`x-norse-client-headers`), read from `headers()`; never `x-norse-*`, `x-middleware-*`, `set-cookie` or other response headers. `x-forwarded-for` is kept for IP resolution (including MBOA `ipSrc`). Without the list (a request that skipped the proxy) a denylist drops ours |
| `cookies` | `{ aj_signals }` only, when present |
| `correlationId` | the active `trace_id`: our trace ID is on Arcjet's record, their decision ID on ours |
| `metadata` | `{ tenant_id, route, deployment, client_signature }`; never a user agent, IP or anything personal (Arcjet stores it unredacted) |

The proxy always overwrites the `x-norse-*` headers, so a client can't forge
them. `x-norse-client-returning` is decided there because the proxy sets the
`session-id` cookie on the response: a server component can't tell a new
client from a returning one.

### Print action

`getPrintableDirectoryData` (`POST /search` with a `next-action` header) is
callable by anyone with the action ID from the JS bundle, so:

- **Tenant from the server.** The request host's; a call whose `tenantId`
  argument is another tenant's is refused
  ([public-endpoint-protection.md](/docs/public-endpoint-protection.md)).
- **Arcjet before any data:** `protectAction({ route: 'print', path: '/<locale>/search' })`,
  method `POST`, base rules plus the print rules. On an enforced host a denial
  returns `null`, which the print dialog shows as its "could not load"
  message; the action never throws for it. On an observe-only host the
  decision runs in `after()`.
- **Every call is logged** (`arcjet_decision`, `route=print`, `ids_requested`,
  `ids_unique`, tenant) and counted in `norse_print_requests_total`. The
  action's own server span carries `arcjet.route` and `arcjet.tenant_id`, so
  print and favorites `/resource/batch` calls can be told apart per tenant.
- **ID cap:** 500 per call (`MAX_PRINT_IDS`). A longer list is refused before
  Arcjet is asked.
- **Per-visitor rate limit** (`DRY_RUN`): keyed on `norse_visitor`, a hash of
  the session cookie the client sent (or of the client IP without one), never
  the IP itself, since IPs rotate. On a first request the proxy has already
  put a new `session-id` into the request's cookies (docs/session-id.md);
  `x-norse-client-returning: 0` tells `arcjet-page.ts` to key on the IP
  instead, so a client that drops cookies can't get a fresh key per request.

### Logs

Every decision outcome is an `arcjet_decision` OTel log record (Loki only,
never stdout); see [observability.md](/docs/observability.md#arcjet_decision)
for its fields and sampling. The pino events `arcjet_denied`,
`arcjet_dry_run_match` and `arcjet_fingerprint_failed` are gone. Only MBOA's
`arcjet_no_client_ip` remains (debug, masked, sampled 5 per minute).

The SDK's own logging goes through `arcjet({ log })` (`sdk-log.ts`): `debug`
and `info` to OTel Logs only (scope `arcjet-sdk`), `warn` and `error` to pino.
Set `ARCJET_LOG_LEVEL=warn` in both DO apps.

Every denial, enforced or not, and every request from an allowed crawler is
also counted per crawler after the response (Blocked Bots and Crawler
traffic widgets); see
[blocked-traffic-analytics.md](/docs/blocked-traffic-analytics.md).

Records contain no full IP (only `client_net`, the /16 or /48), no referer or
origin path or query, no query values, cookies or credentials. Paths never
include the query string.

### Bot report and alert

The PrometheusRule `NorseTenantSearchBurst` (charts) fires on a per-tenant
burst on norse-api. A slow crawl stays under it; the request-signal metrics
(`client_class`, `signal_count`, `norse_arcjet_request_signals_total`, see
[observability.md](/docs/observability.md#request-signals)) show one by the
bot signals of the clients Arcjet allows. Then run `charts/tools/bot-report` (port-forward only; see
its README) or open the Grafana dashboard "Bot traffic / Arcjet":

1. **Missed** (mostly ALLOW): send the Slack report with the `req_` IDs to
   Arcjet. If urgent, write a `DRY_RUN` filter from the top feature, then
   switch it to `LIVE`.
2. **Served-denied** (mostly DENIED_NOT_ENFORCED): consider adding the host to
   `ARCJET_ENFORCED_HOSTS`, after checking the share of returning clients in
   the enforcement report.
3. **Saturated** (many ERROR): a capacity problem.
4. **One request:** click a log row → `trace_id` → its cost in Tempo. The same
   `trace_id` is the `correlationId` on Arcjet's record.

### Open questions for Arcjet

1. Does the dashboard show and search `correlationId` and `metadata`? How long
   are they kept?
2. Is sending `tenant_id` and `client_signature` in `metadata` acceptable? Any
   limits on our plan?
3. How do custom rate-limit characteristics work from `protect()` props (the
   per-visitor print limit)?
4. ~~Exact field names for hosting / VPN in filter expressions.~~ Answered
   2026-11-18: `ip.src.hosting`, `ip.src.crawler`, `ip.src.relay`. In an SDK
   filter they are undetermined (see "Code rules"); `hosting_browser` reads
   `decision.ip` instead.
7. Do remote-rule results appear in `decision.results`, with state and
   conclusion? Does `ip.src.hosting` work in a remote rule in DRY_RUN?
5. Data-retention and data-sent options for Advanced Signals.
6. Do `lreq_` decisions (timeouts or local cache) reach Arcjet at all?
8. What does `ARCJET_SIGNALS` in `reason.allowed` mean (it appears whenever
   the cookie is present)? Is the `aj_signals` token bound to the IP or
   browser, or can a scraper reuse a valid one for its ~15 minutes?

### Privacy (needs sign-off before merge)

- **Newly logged:** allowlisted header values and all header names; referer
  and origin host and shape flags; query key names; the /16 (/48) network;
  optionally `client_ip_hash` (only with `ARCJET_LOG_IP_HASH_KEY`); the IP
  reputation from the Decide API (`ip_hosting`, `ip_vpn`, `ip_proxy`,
  `ip_relay`, `ip_tor`, `ip_asn_name`, `ip_country`), never the IP.
- **Newly sent to Arcjet:** path (no query) and method, `correlationId` (trace
  ID), `metadata` (`tenant_id`, `route`, `deployment`, `client_signature`).
- **No longer sent to Arcjet:** our response headers, every cookie except
  `aj_signals`.
- **Still never logged or sent:** the full IP in our logs, the referer path or
  query, query values, cookies, `authorization`, API keys.

### E2E bypass

Our Playwright suite runs ad hoc against production, where most hosts are
enforced and would deny headless Chromium or rate-limit the runner's IP. A
request whose `x-norse-e2e-bypass` header equals `ARCJET_E2E_BYPASS_TOKEN`
skips Arcjet entirely (`src/lib/arcjet/e2e-bypass.ts`, checked first in
`isDenied` and `protectAction` in `src/lib/arcjet-page.ts`): no Decide call,
no `arcjet_decision` record, no crawler-traffic count, so e2e runs cost no
decisions and stay out of the Blocked Bots and Crawler traffic widgets. The
request's span gets `arcjet.bypass=e2e`.

- **Comparison**: SHA-256 digests compared in constant time; a token under 32
  characters turns the bypass off.
- **Never forwarded**: it is an `x-norse-*` name, which `clientHeaderNamesOf`
  and `isInternalHeaderName` drop, so it is never sent to Arcjet nor listed
  in a decision record.
- **Who sends it**: the e2e `test` (`e2e/helpers/e2e-bypass.ts`) adds it only
  to requests to the tenant's own origins, never to map tiles or analytics,
  and only where the tenant's `arcjetEnforced` fixture is true or the dev
  access gate is expected (dev hosts).
- **Also the dev access gate**: the same header lets a request past the
  emailed-code gate on dev deployments ([dev-access-gate.md](/docs/dev-access-gate.md)).
- **Secret**: one name, `ARCJET_E2E_BYPASS_TOKEN`, with the same random
  value (e.g. `openssl rand -hex 32`) everywhere: Run time env on
  `norse2-prod-search`, `norse2-prod-search-mboa`, `norse-dev-search` and
  `norse-dev-search-mboa`, the repository Actions secret, and your shell for
  a local run against a dev or prod host. Anyone holding it skips bot
  protection on every tenant and the dev access gate: keep it in those places
  only, and rotate them all if it leaks.
  Unsetting it on the apps switches the bypass off.

## Crawl trap: `amp;` keys (ISS-2307)

An outside crawler reads React's correctly escaped `href="…&amp;page=2"`
without decoding the entity and requests `?…&amp;page=2`, so the key arrives
as `amp;page`. Pagination used to copy every key and replace only `page`, so
each hop added a level (`amp;amp;page`, …): 944 URLs up to 35 levels deep in
the 2026-07 to 2026-10 harvest, 87% of them on Maryland (ISS-2379). Every hit
ran a full search against Norse-API. No Norse writer emits such a key and no
reader recognises one.

| Layer | Where | What |
| --- | --- | --- |
| Edge | `src/middlewares/crawlTrapMiddleware.ts`, first in `src/proxy.ts` after the role gate | `410 Gone` (`X-Robots-Tag: noindex`) for any page route the proxy matches (not `/api`, `/admin`, static files, `robots.txt`, `sitemap.xml` or `/sitemaps/`) whose query has a key starting with `amp;` (any case, also percent-encoded), on every tenant, before the tenant lookup: no CMS call, no search, no Arcjet decision. The body is a tiny HTML page with a `nofollow` link to the same URL without the broken keys, so a person who followed a mangled link can continue. |
| Writers | `currentSearchString` (pagination, language switch, and `stringifySearchParams` from `useClientSearchParams`), `sortHref` (sort), `rewriteSearchUrl` (filter navigation, coords redirect) | Drop `amp;` keys when copying the current URL, so a copied URL is never deeper than its source. |
| robots.txt | `src/app/robotsRules.ts`, `User-agent: *` | `Disallow: /*?amp;`, `/*&amp;` (and upper case). Matches a key only: a real `&` or `;` inside a value is percent-encoded. Mixed-case or percent-encoded keys are not covered here; the edge 410 catches them. |

The key test is `isCrawlTrapKey` in `src/lib/crawl-trap.ts`; all three layers
use it. Values are never inspected.

**Paid ads are unaffected.** Watt Advertising's landing URLs
(`/search?query=…&query_label=…&query_type=taxonomy&entry=topic_card&location=…&coords=…`,
plus `gclid`/`gad_*`) carry no `amp;` key, and AdsBot ignores `User-agent: *`
rules anyway. A test pins that shape as allowed at every layer.

**Only this shape is refused.** Every other odd URL shape in ISS-2379 was
decided "preserve" (2026-10-18) and is read by the search-intent lift. Removed
resources keep their 404; the id re-key redirects are ISS-2514 and ISS-2517.

The robots.txt crawler groups and Arcjet's bot denials both come from the
tenant's bot policy ([bot-policy.md](/docs/bot-policy.md)), so they agree by
construction. The trap patterns apply to every crawler and need no Arcjet
counterpart, since the edge 410 comes first.

## Rollout procedure

1. Deploy with `ARCJET_ENFORCED_HOSTS` unset. Every host is observe-only.
2. Do the staging checks in ISS-2423.
3. Read the `arcjet_decision` records and the Arcjet console for 2 to 3 days.
4. Set `ARCJET_ENFORCED_HOSTS` to one agreed host. Watch `arcjet_decision`
   records with `enforced=true` on it for some days.
5. Set `ARCJET_UNENFORCED_HOSTS=mboa.c211.io` on both production apps.
6. Set `ARCJET_ENFORCED_HOSTS=*`. New tenants are then enforced from their
   first request; read its `arcjet_decision` denials in its first week.
7. Remove `mboa.c211.io` from `ARCJET_UNENFORCED_HOSTS` only after MNIT
   replies (ISS-1737).

## Recovery runbook

Anyone with access to the DigitalOcean App Platform apps can do these. Each
takes effect after the redeploy, a few minutes.

| Situation | Action |
| --- | --- |
| Real people are blocked on one host | Add that host to `ARCJET_UNENFORCED_HOSTS`. |
| Real people are blocked everywhere | Set `ARCJET_ENFORCED_HOSTS` to empty. Arcjet keeps logging. |
| Arcjet is slow or down | Nothing on observe-only hosts (the decision runs after the response). Enforced hosts fail open after `ARCJET_TIMEOUT_MS`, so each page view can wait that long. To stop calling it at all, unset `ARCJET_KEY`. |
| A bot we need is denied | On one site: allow it in Site → SEO Settings → Bots and crawlers (no deploy; takes effect when the tenant cache refreshes). For every site: change its category in `src/lib/bot-policy/catalog-data.ts` (code change and deploy). |

Until the redeploy finishes, blocked people see the 403 page. Read the
`arcjet_decision` records (`denied_bots`, `reason_type`, `decision_id`) to find which rule or bot
label caused it.

## Tests

- Unit: `tests/arcjet.test.ts` (rules, enforcement, client IP);
  `tests/arcjet-decision-observability.test.ts` (request sent to Arcjet,
  including an SDK-level check of path/method/`query === ""`, proxy
  `x-norse-*` overwrite, CSP sources, referer shape, client signature,
  sampling and burst mode, the `arcjet_decision` record, the SDK log adapter);
  `tests/arcjet-timing.test.ts`; `tests/telemetry-arcjet-search.test.ts`
  (metric labels);
  `tests/crawl-trap.test.ts` (edge 410, writers, robots patterns);
  `tests/arcjet-e2e-bypass.test.ts` (token check, header never sent).
- E2E runs automatically against the dev hosts only, which stay unenforced.
  A production run is ad hoc (workflow dispatch with `environment: prod`, see
  `e2e/AGENTS.md`) and gets through enforced hosts with the e2e bypass.
  Which hosts are enforced is `arcjetEnforced` in `e2e/fixtures/tenants.ts`.
- The real `403` is covered by `e2e/arcjet-protection.spec.ts`, on enforced
  hosts only: a `curl` user agent gets the `forbidden()` page and a JSON 403
  from `/api/search-pins`; a browser user agent is let through and then
  denied past the per-IP rate limit. CI runs it after the suite, since it
  leaves the runner's IP denied for the TTL.
