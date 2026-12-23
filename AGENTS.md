# Agents

Norse is Connect211's open-source community-resource search engine: a Next.js 16
(App Router) app with Payload CMS 3 embedded in the same process, serving a
multi-tenant directory of Human Services Data Specification (HSDS) resources.
Each tenant (a `ResourceDirectory` in Payload) gets its own branding, feature
flags, and search behavior via `AppConfig` (`src/types/appConfig.ts`), resolved
per-request from the host in `src/app/(app)/shared/utils/appConfig.ts`. There is
no true anonymous/tenant-less request — see "Norse API tenant requirement" below.

See [docs/architecture.md](/docs/architecture.md) for the directory layout,
route-group split, and feature-folder conventions before making structural
changes (new routes, new feature folders, moving files).

See [e2e/AGENTS.md](/e2e/AGENTS.md) for Playwright e2e test conventions (waiting rules, selectors, helper module map).

Other docs, load only when the task touches that area:

- [docs/custom-attributes.md](/docs/custom-attributes.md) — tenant-configurable generic "Datum" fields on resource/search-card layouts.
- [docs/printable-directories.md](/docs/printable-directories.md) — curated branded PDF directory feature.
- [docs/guides.md](/docs/guides.md) — printable guides (HLC211 milestone 3): `enableGuides` flag, Resource Directory → Guides tab (home placement, texts, area source), the `guide-templates` collection (sections, sources copied like landing topics, ready-made areas), translation job; the public app: `/guides` page, home section (carousel or grid), header link, guide dialog and `?guide=&area=` share links, `makeGuide` (Norse-API preview, `print` Arcjet route), CMS bridge, caching; ready-made guides (nightly `checkReadyMadeGuides` job, Guides page list by area, home line for the visitor's saved area, area lookup from the `user-pref-*` cookies); indexable guide pages `/guides/{slug}/{area}` per ready-made pair (template `slug` per locale, old slugs and other locales' slugs 308, slim `guide_page` cache, server-rendered places, `guides-{n}.xml` sitemap, landing pages' indexed locales).
- [docs/translation-usage.md](/docs/translation-usage.md) — metering, monthly limits, alert email and admin usage table for printable directory auto-translation.
- [docs/search.md](/docs/search.md) — how the search dialog's autocomplete, `queryType`/`query` model, and the `/search` request pipeline work, including organization search.
- [docs/caching.md](/docs/caching.md) — `withCache`: Redis vs per-feature in-memory LRUs (entry and size limits per feature), what is cached where (resources are not cached; only cacheable searches and pins are written to Redis, none kept in memory), gzip for values over 8 KB, `norse_cache_*` metrics per feature.
- [docs/area-search.md](/docs/area-search.md) — searching a state, county, city or ZIP as its shape: `region` URL slot and cookie, CMS area-match settings, the map outline (`/api/region-area`), printable directory `regionId`.
- [docs/map-pins.md](/docs/map-pins.md) — every search result on the map (all tenants): `GET /search/pins`, canvas circles plus list pins, the 10,000 cap and its caching.
- [docs/nav-from.md](/docs/nav-from.md) — the short-lived `nav-from` cookie: result clicks, page changes and refinements tell the next request their searchId, rank or refinement type; proxy reads, validates and deletes it, pages forward `x-search-id`/`x-rank` and `x-parent-request-id`/`x-refinement-type` to Norse-API; path scoping, prefetches, browser cache.
- [docs/search-intent.md](/docs/search-intent.md) — how a `/search` URL is read into a typed search intent and envelope (slots, lift, generations, serializer), how the resolver machine decides what the page and dialog do (including the AI-classification deep-link gate), and how to add a slot.
- [docs/scorecards.md](/docs/scorecards.md) — managing per-tenant AI-classification taxonomy-to-need weights.
- [docs/scheduled-pdf-delivery.md](/docs/scheduled-pdf-delivery.md) — emailing printable directory PDFs on a weekly/monthly schedule: daily Payload job, server-side rendering via an internal Pages API route.
- [docs/search-deep-link-geocoding.md](/docs/search-deep-link-geocoding.md) — forward-geocoding a deep link's `location` when `coords` is missing (all tenants).
- [docs/tenant-api-key.md](/docs/tenant-api-key.md) — per-tenant Norse API authentication key (`x-api-key`), caching, and bulk backfill endpoint.
- [docs/bot-policy.md](/docs/bot-policy.md) — which bots may use a site: per-tenant Site → SEO → Bots and crawlers (presets, category → bot tree), the bot catalog over Arcjet labels, one verdict driving both robots.txt and Arcjet's bot denial, print intersection, per-bot Redis minute limit.
- [docs/dev-access-gate.md](/docs/dev-access-gate.md) — keeping dev deployments private: `DEV_ACCESS_GATE_SECRET` makes every page ask for a code emailed to a CMS user of the host's tenant or an address on the Site's "Dev site visitors" list; proxy check of a signed cookie, request/verify routes, CMS email endpoint, limits, e2e bypass and the `dev-access-gate` spec.
- [docs/bot-protection.md](/docs/bot-protection.md) — Arcjet bot protection on directory pages: covered routes, env-only enforcement (no Payload setting), rollout and recovery runbook; robots.txt rules and the `amp;` crawl-trap 410.
- [docs/public-endpoint-protection.md](/docs/public-endpoint-protection.md) — the shared guard of public server actions and `/api` routes (host tenant, login wall, Redis limits, Arcjet), what each endpoint checks, SMS and short-link rules, error alerts, CMS actions; read before adding a `'use server'` file or an `/api` route.
- [docs/blocked-traffic-analytics.md](/docs/blocked-traffic-analytics.md) — counting requests per tenant, crawler and outcome (blocked, logged, allowed; Arcjet `ip_rate_limited`; load limits `busy` and `rate_limited` with the User-Agent-named bot; older `shed`; in-memory, pushed to Norse-API each minute, stored hourly) for the Blocked Bots and Crawler traffic analytics widgets; classification rules.
- [docs/load-shedding.md](/docs/load-shedding.md) — load limits: per tenant for people, per tenant on landing pages for clients without a session cookie, and lanes across all tenants for named bots (Google and Bing, every other bot; every page); concurrency per instance (HTTP-level hook) and requests per minute (proxy, Redis), the branded 429 busy page, env vars and metrics.
- [docs/cms-app-separation-plan.md](/docs/cms-app-separation-plan.md) — `NORSE_ROLE` (`app`/`cms`/`all`): running the public app without a database and the Payload CMS as a separate app; the `@/lib/cms` bridge, the CMS internal API, the lint rule, env per app and rollout.
- [docs/cms-app-release-plan.md](/docs/cms-app-release-plan.md) — rollout of the CMS/app split for multi-tenant and MBOA: images, hostnames, environment per app, dashboard settings, step-by-step release with checks and rollback.
- [docs/session-id.md](/docs/session-id.md) — the `session-id` cookie: minted by the proxy on a first request and put into the request too (first render, `x-session-id` to Norse-API, `appConfig.sessionId`), `SameSite=Lax`, browser-session lifetime, early proxy returns, Arcjet visitor key.
- [docs/analytics-context-headers.md](/docs/analytics-context-headers.md) — context only Norse knows, sent to Norse-API on search and resource calls for the analytics events: `x-session-id`, `x-surface`, `x-website-id`, `x-utm-source`, `x-referrer-host`, `x-bot-verdict` (enforced Arcjet hosts only); what the proxy forwards, kept out of the search cache key.
- [docs/analytics-events.md](/docs/analytics-events.md) — events Norse posts to Norse-API itself (`POST /analytics/v2/events`): the searchId of the results on screen (`x-search-id`, kept in the search cache, a new UUIDv7 on a cache hit or a joined fetch) and the cache-hit `search` event (`servedFrom: "norse_cache"`, `resultsFromSearchId`), sent after the response; when none is sent; browser events (`trackBrowserEvent`, page queue, `POST /api/analytics/interactions`, `ANALYTICS_V2_BROWSER_EVENTS`, no retries).
- [docs/locale-routing.md](/docs/locale-routing.md) — how a request's language is chosen: prefixed vs unprefixed paths, the `NEXT_LOCALE` cookie and the only two places allowed to write it (document navigations in the proxy, the language switcher via `POST /api/locale`), `useLocalePrefix`.
- [docs/seo.md](/docs/seo.md) — technical SEO on existing pages: self-referencing canonical on resource detail pages; the CMS SEO Settings group hidden unless `NEXT_PUBLIC_ALLOW_SEARCH_ENGINES=true` (dev); `/search` titles, descriptions and canonicals (trusted topic and region names, matching landing page, lookups, caching, failures); status of the sitemap and HTML caching.
- [docs/resource-sitemap.md](/docs/resource-sitemap.md) — resource detail pages in the XML sitemap: nightly `refreshResourceSitemap` job (Norse-API id listing → Redis, stable files, atomic switch), `/sitemaps/resources-{n}.xml` served from Redis and memory only, manual refresh endpoint, measured cost.
- [docs/custom-menu.md](/docs/custom-menu.md) — header and footer custom menus: links shared by every locale, only the name translated, English-name fallback in `buildAppConfig`, auto-translation of names.
- [docs/template-tags.md](/docs/template-tags.md) — `{name}`, `{phone}`, `{email}` in any CMS-configured text (legal pages, footer, …): where the values come from, how `buildAppConfig` replaces them, adding a tag.
- [docs/cms-app-release-plan.md](/docs/cms-app-release-plan.md) — running the split CMS/app deployment for multi-tenant and MBOA: images, hostnames, environment per app, dashboard settings, how releases deploy, checks and rollback.
- [docs/landing-pages.md](/docs/landing-pages.md) — SEO landing pages (topic × place × locale): Tenant → SEO and Resource Directory → Landing Pages settings, region picker, topics, URL shape and reserved slugs, collections and bridge, generation job, old-URL redirects, page copy (layers, `{location}` per locale, translation, previews), page list and editor, languages for search engines (sitemaps, hreflang, noindex), XML and HTML sitemaps, caching, count job, coverage (indexing and redirect minimums by result count, bigger-area alert, coverage email and Send report now), analytics (Umami `surface` fields, `landing_low_results_redirect`), e2e specs.
- [docs/observability.md](/docs/observability.md) — traces, metrics and logs: OTLP pipeline, service names (`norse-app`/`norse-cms`), sampling and trace boundaries (app → CMS link), Postgres/Redis spans, env vars, Prometheus metric names, log fields, Arcjet failure reading guide, and the local stack.

## Feature documentation

Every non-trivial feature gets a doc at `docs/<feature-name>.md`, following
the existing files above as the template (purpose, where it's configured,
high-level architecture). When building a new feature, create its doc in the
same change and add it to the "Other docs" list above. When changing an
existing feature's behavior, update its doc in the same change — don't let
`docs/*.md` drift from what the code actually does.

## Local environment safety

`DATABASE_URI` and `CACHE_REDIS_URI` must point at a local/dev Postgres and
Redis (Valkey), never a shared or production instance — both hold live tenant
data (`compose.yaml` provisions local `norse-db`/`valkey` services for this).
See [docs/architecture.md](/docs/architecture.md#infrastructure--external-services)
for what each cached/stored value actually is (including Keycloak, S3, Umami,
and the `mboa` tenant's special deployment).

## Commands

- `npm run dev` / `npm run build` / `npm run lint` / `npm run format` (`format:check` in CI).
- `npx tsc --noEmit -p tsconfig.json` — full type check; not run by `lint`, and `get_errors` can show stale results on newly created files, so prefer this when in doubt.
- `npm run create-migration -- <name>` then regenerate types — required after any Payload schema change (see workflow below).
- `npm run generate:api-sdk` — regenerate the Norse API SDK client from the OpenAPI spec (see workflow below).
- `npm run test:e2e` (and `test:e2e:<project>` variants) — Playwright suites; see `e2e/AGENTS.md`.
- CI (`pull-request-check.yml`) runs `lint`, `format:check`, `build` — match these locally before considering work done.

## Conventions

- Import paths: `@/*` → `src/*`, `@payload-config` → `src/payload/payload-config.ts`, `@payload-types` → `src/payload/payload-types.ts` (tsconfig.json). Imports are auto-sorted by `@trivago/prettier-plugin-sort-imports` — run `npm run format` rather than hand-ordering them.
- No default `React` import in TSX (ESLint `no-restricted-imports`); use named imports only.
- `tsconfig.json` has `strict: false` but `strictNullChecks: true` — null/undefined handling is checked, other strict rules are not.
- ESLint ignores generated/vendored code: `src/payload/migrations`, `src/payload/payload-types.ts`, `src/lib/api/generated`, `.agents/`, `.claude/`, `widget/`. Don't hand-edit files under these paths — regenerate instead.
- Before adding or upgrading a package, run `npm view <pkg> deprecated` and check peer ranges.
- Adding, renaming or changing the default of an environment variable: update `.env.examples` in the same change, with a one-line comment (what it does, its default, what empty or `0` means).

## Available Skills

Skills live in `.agents/skills/`. Load one via the skill tool when its trigger matches the task at hand.

### UI & Design

- **adapt** ([`.agents/skills/adapt`](.agents/skills/adapt/SKILL.md)) — responsive design across screen sizes/devices. Use for breakpoints, mobile layouts, touch targets, viewport adaptation.
- **animate** ([`.agents/skills/animate`](.agents/skills/animate/SKILL.md)) — add purposeful animation and micro-interactions to an existing feature.
- **audit** ([`.agents/skills/audit`](.agents/skills/audit/SKILL.md)) — run an accessibility/performance/theming/anti-pattern audit, producing a scored, severity-rated report.
- **bolder** ([`.agents/skills/bolder`](.agents/skills/bolder/SKILL.md)) — amplify a bland, generic, or overly safe design to add visual impact and personality.
- **clarify** ([`.agents/skills/clarify`](.agents/skills/clarify/SKILL.md)) — improve confusing UX copy: error messages, labels, microcopy, instructions.
- **colorize** ([`.agents/skills/colorize`](.agents/skills/colorize/SKILL.md)) — add strategic color to a monochromatic or dull-looking feature.
- **delight** ([`.agents/skills/delight`](.agents/skills/delight/SKILL.md)) — add joy, personality, and small delightful touches to make an interface memorable.
- **distill** ([`.agents/skills/distill`](.agents/skills/distill/SKILL.md)) — simplify and declutter a UI by stripping unnecessary complexity.
- **impeccable** ([`.agents/skills/impeccable`](.agents/skills/impeccable/SKILL.md)) — build distinctive, production-grade, non-generic frontend UI. Use for new components/pages/apps, or when another design skill needs project context (`craft`/`teach`/`extract` modes).
- **layout** ([`.agents/skills/layout`](.agents/skills/layout/SKILL.md)) — fix spacing, visual rhythm, and hierarchy problems (monotonous grids, crowded UI, alignment).
- **optimize** ([`.agents/skills/optimize`](.agents/skills/optimize/SKILL.md)) — diagnose and fix UI performance: slow loads, jank, bundle size, images.
- **overdrive** ([`.agents/skills/overdrive`](.agents/skills/overdrive/SKILL.md)) — push a UI implementation to the technical extreme (shaders, spring physics, scroll effects) when asked to "wow" or go all-out.
- **polish** ([`.agents/skills/polish`](.agents/skills/polish/SKILL.md)) — final pre-ship pass fixing alignment/spacing/consistency micro-issues.
- **quieter** ([`.agents/skills/quieter`](.agents/skills/quieter/SKILL.md)) — tone down an overly loud, aggressive, or garish design.
- **shape** ([`.agents/skills/shape`](.agents/skills/shape/SKILL.md)) — plan the UX/UI for a feature _before_ writing code; produces a design brief.
- **typeset** ([`.agents/skills/typeset`](.agents/skills/typeset/SKILL.md)) — fix typography: font choice, hierarchy, sizing, weight, readability.
- **web-design-guidelines** ([`.agents/skills/web-design-guidelines`](.agents/skills/web-design-guidelines/SKILL.md)) — review UI code against Web Interface Guidelines for accessibility/UX compliance.

### Framework & Platform Specific

- **arcjet** ([`.agents/skills/arcjet`](.agents/skills/arcjet/SKILL.md)) — add Arcjet security (rate limiting, bot detection, prompt-injection/PII blocking) to any code path: routes, API endpoints, AI tool calls, background jobs.
- **google-cloud-recipe-auth** ([`.agents/skills/google-cloud-recipe-auth`](.agents/skills/google-cloud-recipe-auth/SKILL.md)) — authenticate/authorize to Google Cloud services (ADC, service identities, human users).
- **jotai** ([`.agents/skills/jotai`](.agents/skills/jotai/SKILL.md)) — Jotai adapter for json-render's `StateStore` interface (`@json-render/jotai`).
- **keycloak-admin** ([`.agents/skills/keycloak-admin`](.agents/skills/keycloak-admin/SKILL.md)) — Keycloak realm/client/OAuth/user/role/group/theme administration via the Admin API.
- **payload** ([`.agents/skills/payload`](.agents/skills/payload/SKILL.md)) — work with Payload CMS collections, fields, hooks, access control; debugging validation, relationship, or transaction issues. See the Payload Feature Workflow below.
- **playwright-cli** ([`.agents/skills/playwright-cli`](.agents/skills/playwright-cli/SKILL.md)) — browser automation for navigating pages, filling forms, screenshots, and e2e-style extraction.
- **react-pdf** ([`.agents/skills/react-pdf`](.agents/skills/react-pdf/SKILL.md)) — generate PDF documents (invoices, reports, forms) with `@react-pdf/renderer`. Prefer over a generic "pdf" skill.
- **vercel-composition-patterns** ([`.agents/skills/vercel-composition-patterns`](.agents/skills/vercel-composition-patterns/SKILL.md)) — React composition patterns (compound components, render props, context) for refactoring boolean-prop-heavy components or designing reusable APIs.
- **vercel-react-best-practices** ([`.agents/skills/vercel-react-best-practices`](.agents/skills/vercel-react-best-practices/SKILL.md)) — React/Next.js performance guidelines (components, data fetching, bundling) from Vercel Engineering.
- **vercel-react-view-transitions** ([`.agents/skills/vercel-react-view-transitions`](.agents/skills/vercel-react-view-transitions/SKILL.md)) — implement React's View Transition API for page/route transitions, shared-element animations, list reorder, enter/exit animations.

## Payload Feature Workflow

When working on a Payload feature, follow this workflow:

1. Open the Payload dashboard first and decide where the new config or field should live in the admin UI. Place it where a content manager would naturally expect to find it.
2. Find the corresponding Payload config in code. For search-related settings, this often means [src/payload/collections/ResourceDirectories/tabs/search.ts](/src/payload/collections/ResourceDirectories/tabs/search.ts).
3. Add the new field to the Payload config.
4. Decide whether the field should be localized. If the value is user-facing copy, it will often need `localized: true`.
5. If the field is a localized search text, add it to `SEARCH_TEXT_FIELDS` in [src/payload/jobs/translate.ts](/src/payload/jobs/translate.ts) so automatic translation continues to work.
6. Create the Payload migration and regenerate types after the schema change. Use `npm run create-migration -- <name>` and then regenerate types.
7. Prefer additive, backward-compatible changes. Do not push destructive migrations directly unless there is a clear, intentional reason and the change has been reviewed with backward compatibility in mind.

For simple extensions, expect the work to include both the admin schema change and the generated migration/types so deployed environments can boot cleanly and apply `payload migrate` successfully.

## OpenAPI SDK Workflow

The Norse API is a separate NestJS service. For internal API integrations, treat OpenAPI as source of truth and use generated SDK clients — never hand-write `fetch` calls to it.

1. Generate SDK with `npm run generate:api-sdk`.
2. Use shared clients from `src/lib/api/clients.ts` instead of creating ad-hoc SDK instances in feature files.
3. Prefer generated DTOs from `src/lib/api/generated/data-contracts.ts` for API contracts.
4. Remove duplicate hand-written API request/response types when the generated type already exists.
5. Keep app-specific UI/domain types when they represent transformed view models (not raw API contracts).
6. If API behavior and generated types diverge, update the OpenAPI spec first, then regenerate.

## Norse API tenant requirement

Every Norse API request must include a tenant id (`x-tenant-id` / `tenant_id`).
Tenant defines the data blend; no-tenant requests are invalid.
Fail fast in the service that calls Norse API — do not invent shared cache keys
or send anonymous requests.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
