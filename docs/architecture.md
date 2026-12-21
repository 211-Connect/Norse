# Architecture

Read this before adding a new route, a new feature folder, or moving files. It
describes how the codebase is organized, not how any one feature works —
feature-specific behavior lives in `docs/*.md` (see [AGENTS.md](/AGENTS.md))
or in the code itself.

## Two Next.js apps in one process

`src/app` has two top-level route groups that behave like separate apps
sharing a build:

- `(app)` — the public/tenant-facing Next.js app (search, resource pages,
  favorites, printable directories, home). Everything under
  `src/app/(app)/` follows the feature-folder convention below.
- `(payload)` — the Payload CMS admin UI (`/admin`) and Payload's own API
  routes. Generated/framework-owned (`admin/importMap.js`, `layout.tsx` are
  ESLint-ignored) — don't hand-edit; regenerate via Payload CLI
  (`npm run generate:importmap`) if it drifts.

`src/pages/` holds a single internal Pages Router API route,
`api/internal/printable-directory-pdf.ts`, for server-side PDF rendering:
App Router and Payload code is compiled for React Server Components, where
the React-PDF templates can't run (see
[scheduled-pdf-delivery.md](./scheduled-pdf-delivery.md)). Don't add pages
there. Its existence makes Next type `useSearchParams()`/`usePathname()` as
nullable app-wide, so handle `null` at call sites.

Payload itself is embedded via `withPayload()` in `next.config.js`, not a
separate service — `src/payload/payload-config.ts` is the single Payload
config (collections, endpoints, jobs) and is reached via the `@payload-config`
path alias.

## `(app)` structure: `features/` + `shared/`

```
src/app/(app)/
├── [locale]/         route segments (App Router pages/layouts only — thin)
├── features/         one folder per product area
│   ├── home/
│   ├── search/
│   ├── resource/
│   ├── favorites/
│   ├── printable-directories/
│   ├── landing-pages/   SEO landing pages ([landing-pages.md](landing-pages.md))
│   ├── resource-sitemap/ resource pages in the XML sitemap ([resource-sitemap.md](resource-sitemap.md))
│   └── error/
└── shared/           cross-feature code
```

Convention: page/layout files under `[locale]/` stay thin — they fetch
data (`getAppConfigWithoutHost`, `initTranslations`, session), then delegate
to a component in the matching `features/<name>/components/` folder. Look at
an existing page (e.g. `[locale]/(rest)/favorites/page.tsx`) as the template
for a new route: resolve `appConfig` for the locale, initialize i18n
namespaces, wrap children in `PageWrapper`. A page that serves directory
data also calls `await protectPage(path)` (`src/lib/arcjet-page.ts`) first,
before any data fetch, passing the path without the query string; so does
its `generateMetadata` if it fetches directory data.

Bot protection (Arcjet) is per page, not in `src/proxy.ts`, and its
enforcement is set by env vars, not in Payload. See
[bot-protection.md](/docs/bot-protection.md) for the covered routes, the
config, the rollout and the recovery runbook.

`src/proxy.ts` resolves each host's locales, login wall and `noindex` from
`/api/getTenantBasicConfig`, cached in memory per instance for 15 minutes and
not invalidated on save, so a change to these settings takes up to 15 minutes
to reach every app instance. It calls the route on `PAYLOAD_CMS_URL` when set, otherwise on the
tenant's own public host, which goes out through Cloudflare, whose WAF can
answer `403`. The tenant is passed as `?host=`, and `PAYLOAD_API_ROUTE_SECRET`
travels in the `x-internal-api-key` header, never in the URL. A failed
lookup logs `tenant_basic_config_fetch_failed` with the status, `fetchUrl`,
`server`, `cf-ray`, `cf-mitigated` and the start of the body: a Cloudflare
block shows a `cf-ray` and an HTML body.
While a lookup is failing the proxy keeps serving the host's last good
config and retries every 10 seconds. Only a host it never fetched
successfully (since that instance started) gets default locales and **no
login wall**.

Every page is served with `Cache-Control: private, no-cache`, except resource
detail pages (`private, max-age=1800`; `private, no-store` when the response
consumed a `nav-from` cookie, see [nav-from.md](/docs/nav-from.md)): all pages render per request (CSP
nonce, cookies), so none may sit in a shared cache. Cacheable HTML is
ISS-2681 ([seo.md](/docs/seo.md)).

`shared/` holds code used by more than one feature:

| Folder            | Contents                                                          |
| ------------------ | ------------------------------------------------------------------ |
| `utils/appConfig.ts` | Resolves `AppConfig` for a request (`getAppConfig` by host, `getAppConfigWithoutHost` by locale only) |
| `serverActions/`   | Next.js server actions, grouped by domain (`favorites/`, `printableDirectories/`) |
| `services/`        | Server-side data-fetching (e.g. `resource-service.ts`, `search-service.ts`) — call the Norse API via `src/lib/api/clients.ts` |
| `components/`      | Cross-feature UI (`page-wrapper`, `providers`, `directory-print/`) |
| `store/`           | Jotai atoms (e.g. `results.ts` — the `ResultType` shape used by search cards) |
| `context/`, `hooks/`, `theme/`, `i18n/`, `lib/` | As named |

A feature folder mirrors this shape at smaller scale (its own `components/`,
sometimes `hooks/`/`types/`), and can have two "parallel" component systems —
e.g. `search/components/search-card-components/` vs
`resource/components/resource-components/` both render the same
`ResourceComponentId`/`SearchCardComponentId` layout items but for different
surfaces (search result card vs full resource page). When adding a component
usable on both, make the resource-page one the source of truth and the
search-card one a thin wrapper around it.

## Multi-tenant `AppConfig`

Every tenant is a `ResourceDirectory` document in Payload. Nearly every
request-handling code path needs the resolved `AppConfig` for that tenant
(branding, feature flags, search engine, locales, layout config) — it's
fetched once per request via `getAppConfig`/`getAppConfigWithoutHost`
(`src/app/(app)/shared/utils/appConfig.ts`) and threaded through explicitly
(not global state). When adding a new per-tenant setting, add it to
`AppConfig` (`src/types/appConfig.ts`) and to the corresponding Payload tab
under `src/payload/collections/ResourceDirectories/tabs/` — see "Payload
Feature Workflow" in [AGENTS.md](/AGENTS.md).

## Search

Search behavior branches on `appConfig.search.searchEngine`:
`classic` | `hybrid` | `ai_classification`. The search page
(`[locale]/(rest)/search/page.tsx`) resolves the query, optionally geocodes a
location, calls `findResources` (legacy/classic+hybrid path) or the v2
geospatial path, then renders `SearchPageShell`. Search result cards and the
resource detail page render a tenant-configured list of layout components
(`cardLayout` / resource `leftColumn`/`rightColumn`) resolved through a
component registry — see the "parallel component systems" note above. See
[docs/search.md](/docs/search.md) for the full autocomplete/`queryType`
architecture, including the organization search flow.

## Norse API

`src/lib/api/clients.ts` holds the shared SDK client instances, generated
from an OpenAPI spec via `npm run generate:api-sdk` into
`src/lib/api/generated/`. Every request must carry a tenant id — see "Norse
API tenant requirement" in [AGENTS.md](/AGENTS.md). Prefer the generated DTOs
in `src/lib/api/generated/data-contracts.ts` over hand-written request/response
types; keep hand-written types only for transformed view models (e.g.
`ResultType` in `shared/store/results.ts`), not raw API contracts.

## Infrastructure & external services

### Database

Single Postgres instance, owned entirely by Payload (`@payloadcms/db-postgres`,
`DATABASE_URI`) — there's no separate app-level ORM; all reads/writes to
tenant config, resource directories, users, etc. go through Payload's local
API. **Point local `DATABASE_URI` at a local/dev Postgres, never at a shared
or production database** — migrations and routine dev usage would otherwise
mutate real tenant data. `compose.yaml`'s `norse-db` service provisions one
locally. `reset-db.sh` (gitignored, contains real prod credentials — never
commit or share it) is the internal workflow for pulling a fresh prod dump
into that local DB.

### Cache (Redis / Valkey)

`CACHE_REDIS_URI` backs `src/cacheService.ts`, which exposes three
purpose-scoped clients over three logical Redis DBs (`ioredis`'s numeric `db`
option — one connection URI, not three separate instances):

| Instance                  | DB # | Purpose                                                                                                                                                                          |
| -------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cacheService`             | 0    | General app cache                                                                                                                                                               |
| `translationCacheService`  | 1    | Translation job caching                                                                                                                                                          |
| `apiConfigCacheService`    | 2    | One-way config channel: Payload pushes tenant config (facets, hybrid search config, orchestration config, Keycloak realm id, enabled locales, analytics config) into Redis on save, so the **Norse API (NestJS)** can read current tenant config without calling back into Payload |

Redis is a cache, never a dependency: every `CacheService` call fails open
(a miss, or a skipped write) and callers fetch from the source. When the
connection drops, `ioredis` keeps reconnecting with backoff capped at 5 s, and
commands fail fast meanwhile (`enableOfflineQueue: false`) rather than
waiting out `commandTimeout`. A failed first connect is retried after a 10 s
cooldown. Neither case disables the cache until a restart.

What is cached in Redis and in each instance's per-feature memory caches:
[caching.md](/docs/caching.md).

Point `CACHE_REDIS_URI` at a local Redis/Valkey for development
(`compose.yaml`'s `valkey` service) — same "don't touch shared state"
reasoning as the database.

### Auth (Keycloak)

Authentication is Keycloak via `next-auth`'s `KeycloakProvider` (`src/auth.ts`,
`src/app/(app)/api/auth/[...nextauth]/route.ts`). Each tenant (`Tenant` in
Payload) has its own Keycloak **realm**, configured as `tenant.auth.realmId` in
the Payload admin; `getKeycloakIssuer(realmId)`
(`src/utils/getKeycloakIssuer.ts`) builds the per-tenant issuer URL from
`KEYCLOAK_BASE_URL`. The realm id is also pushed through the
`apiConfigCacheService` channel above (`Tenants/hooks/pushRealmIdToCache.ts`)
so the Norse API can resolve auth per tenant. Branding (logo/colors) can sync
onto the Keycloak login theme — see
`ResourceDirectories/hooks/keycloakRealmBranding.ts`.

### Maps

Two map adapters exist side by side under
`src/app/(app)/shared/components/map/` (`mapbox/`, `maplibre/`), selected in
`map-renderer.tsx`. **MapLibre is the active adapter** (hardcoded
`adapterName = 'maplibre'`) — the Mapbox adapter and its env vars
(`NEXT_PUBLIC_MAPBOX_API_KEY`, `NEXT_PUBLIC_MAPBOX_STYLE_URL`) still exist in
the codebase but aren't wired up by default. `NEXT_PUBLIC_MAPLIBRE_STYLE_URL`
points at a hosted style JSON.

### Storage (S3)

Tenant media (logos, favicons, etc.) is stored in S3-compatible object
storage via `@payloadcms/storage-s3`, configured with the `MEDIA_S3_*` env
vars, and served through Payload's `TenantMedia` collection and the
`/api/tenant-media/file/**` route (see `next.config.js` `images.remotePatterns`).

### Analytics (Umami)

`UMAMI_API_URL`/`UMAMI_TEAM_ID`/credentials configure a self-hosted Umami
instance. `Tenants/hooks/createUmamiWebsite.ts` auto-provisions an Umami
website per tenant; `NEXT_PUBLIC_UMAMI_SCRIPT_URL` is the client-side tracking
script. Resolved analytics config is also cached through the
`apiConfigCacheService` channel (`resolveAnalyticsContext.ts`).

### Locales & translations — two separate systems

Don't conflate these:

1. **Static UI copy** (`public/locales/<lang>/*.json`, i18next namespaces) —
   English source files are machine-translated into the other locales via
   `npm run sync-translations` (`bin/sync-translations.ts`, Azure/Google
   Translate; `-- guides.json common.json:header.guides` limits it to files
   or single keys). `categories.json`/`dynamic.json`/`suggestions.json` are
   excluded from this sync (generated separately, gitignored).
   Counted strings need every plural form of the language, or i18next shows
   English for the missing ones (Russian "5 results"). The sync copies the
   forms English lacks (`_few`, `_many`…, `bin/plural-forms.ts`) from
   `_other`, to be corrected by hand; `tests/plural-forms.test.ts` fails when
   one is missing.
   An empty string means "no text" (`page-home` `meta_title`). i18next 27
   shows the key instead by default, so every `init()` sets
   `returnEmptyString: true`.
2. **Tenant CMS content** (localized Payload fields on `ResourceDirectories`,
   e.g. brand copy, search text) — auto-translated per tenant by the Payload
   jobs queue (`src/payload/jobs/translate.ts`) on save. See the "Payload
   Feature Workflow" step about `SEARCH_TEXT_FIELDS` in
   [AGENTS.md](/AGENTS.md) before adding a new localized field.

`src/payload/i18n/locales.ts` is the single source of truth for supported
locales (`locales`, `defaultLocale`) used by both systems.

### mboa — a specific tenant deployment

`mboa` is a real client with its own separate deployment, not just a generic
tenant: its images (`norse-app-mboa`, `norse-cms-mboa`) are built with
`NEXT_PUBLIC_CUSTOM_BASE_PATH=/adresources` and
`NEXT_PUBLIC_WITH_TRAILING_SLASHES=true` (see `deploy-images.yaml` and
[cms-app-separation-plan.md](/docs/cms-app-separation-plan.md)), and its inbound requests arrive through the mn.gov proxy
(`MBOA_PROXY_IP` in `src/lib/arcjet/client-ip.ts`). That IP is in Arcjet's trusted
`proxies` list, so Arcjet resolves the real client from `x-forwarded-for`
instead of treating every MBOA visitor as one address. The proxy IP is not
allow-listed as a bot; bots behind it are still detected (the default bot
policy allows the ones MBOA depends on, e.g. `SITEIMPROVE_CRAWLER`; see
[bot-policy.md](/docs/bot-policy.md)). `mboa.c211.io` stays in `ARCJET_UNENFORCED_HOSTS`
(and out of `ARCJET_ENFORCED_HOSTS` on the MBOA app) until MNIT confirms
which automated traffic is theirs
(ISS-1737): Arcjet still runs and writes `arcjet_decision` records with `enforced=false`,
but the request is not blocked. On that host only, a request that arrives
via the mn.gov proxy with only private hops in front of it (State network
visitors) is sent to Arcjet with `ipSrc` set to the hop that proxy appended
(`internalIpSrc`), so it still gets a bot decision; everywhere else a
missing client IP goes to Arcjet unchanged, because forwarding headers can
be spoofed. Everyone behind that hop shares one IP identity, so a future
IP-keyed rate limit must use a session or user characteristic there. Changes to `NEXT_PUBLIC_CUSTOM_BASE_PATH`/trailing-slash
handling or Arcjet rules should be checked against this deployment.

The rule set (`buildArcjetRules` in `src/lib/arcjet/rules.ts`) also carries a
`filter` rule denying requests with no `User-Agent`
(`NO_USER_AGENT_FILTER`, ISS-1744): such requests cannot be evaluated by the
bot rule and otherwise end as `CONCLUSION_ERROR` (fail-open). It is `LIVE`
(645 matches in the 7 days to 2026-12-01). On 2026-10-16 the only traffic
observed in this class was Outlook link-scanning from Microsoft's
`2a01:111:f400::/48` range. The full rule list, the code rules and how a
`DRY_RUN` rule is promoted are in [bot-protection.md](/docs/bot-protection.md)
("Rules").

#### Blocked traffic analytics (ISS-2366)

Every denial (enforced `DENY`, rate-limited, and observe-only
`DENIED_NOT_ENFORCED`), every request from an allowed crawler and every
load-limit 429 is counted in memory per server instance, by tenant, UTC
hour, crawler, outcome and classification, and pushed to Norse-API once a
minute; the **Blocked Bots** and **Crawler traffic** dashboard widgets read
the hourly totals back. Pipeline and limits:
[docs/blocked-traffic-analytics.md](/docs/blocked-traffic-analytics.md).

The `classification` is decided by `classifyBlockedTraffic` in
`src/lib/arcjet-classification.ts` from the SDK's own category map
(`categories` in `@arcjet/protocol`, pinned in package.json). When a bot
carries several signals the most severe wins: nefarious > seo > unknown.

| Classification | Rule |
| --- | --- |
| `nefarious` | Any member of `CATEGORY:PROGRAMMATIC`, `CATEGORY:TOOL`, `CATEGORY:BOTNET`, `CATEGORY:AI`, `CATEGORY:ARCHIVE`, `CATEGORY:ACADEMIC`; the labels `UNKNOWN_BOT` and `HEADLESS_*`; and **any filter-rule denial** (`reason: filter`, e.g. the no-User-Agent filter). |
| `seo` | Any member of `CATEGORY:ADVERTISING` or `CATEGORY:OPTIMIZER`, plus the named SEO vendors the map files elsewhere: `SEMRUSH_CRAWLER`, `AHREFS_CRAWLER`, `AHREFS_SITE_AUDIT`, `MOZ_CRAWLER`, `DATAFORSEO_CRAWLER`, `MAJESTIC_CRAWLER`, `BRIGHTEDGE_CRAWLER`, `BOTIFY_CRAWLER` — unless a nefarious rule also matches (`BOTIFY_CRAWLER` is in `CATEGORY:AI`, so it is `nefarious`). |
| `unknown` | Everything else: `CATEGORY:UNKNOWN` bots not named above, bots in no category, and categories outside both lists (e.g. `CATEGORY:SOCIAL`, `CATEGORY:SEARCH_ENGINE` — normally allowed anyway). |

Tests in `tests/arcjet-classification.test.ts` run against the real map, so
an SDK upgrade that moves a bot between categories shows up there.

### Historical note: Strapi → Payload

Norse originally ran on Strapi. `src/payload/migrations/` (notably
`tenants.ts`, and the `Strapi*` types in `types.ts`) is a one-time
data-migration tool that reads from a legacy Strapi instance
(`STRAPI_URL`/`STRAPI_TOKEN`) and writes into Payload — **it is not an active
integration**. Payload is the only CMS in current use; don't assume Strapi is
reachable or relevant outside that migration path.

## Payload (`src/payload/`)

| Folder        | Contents                                                                 |
| ------------- | ------------------------------------------------------------------------- |
| `collections/`| One folder per collection (`ResourceDirectories`, `Tenants`, `Users`, `TenantMedia`, `HybridSearchConfig`, `OrchestrationConfig`). `ResourceDirectories` is the tenant collection and is the largest — its `tabs/` split the admin UI (`search.ts`, `resource.ts`, etc.) |
| `endpoints/`  | Custom Payload REST endpoints, registered in `payload-config.ts`          |
| `jobs/`       | Payload jobs queue tasks, notably `translate.ts` (auto-translation — see repo conventions before touching localized fields) |
| `fields/`, `components/` | Reusable field configs and custom admin-UI React components   |
| `migrations/` | Generated, ESLint-ignored — never hand-edit; regenerate via `npm run create-migration -- <name>` |
| `payload-types.ts` | Generated, ESLint-ignored — regenerate via `npm run generate:types` after any schema change |

## Widget (`widget/`)

A separate, embeddable search widget (`search-modal`, `search-results-list`)
built independently of the main app and ESLint-ignored — treat it as a
distinct package, not part of the `(app)` feature-folder conventions above.
