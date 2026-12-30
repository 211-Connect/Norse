# Observability

Norse runs on DigitalOcean App Platform as two components since the app/CMS
split ([`NORSE_ROLE`](/docs/cms-app-separation-plan.md)): the public app
(`norse-app`, no database) and the Payload CMS (`norse-cms`), each one Node
process per container behind a CDN and a load balancer. Locally
(`NORSE_ROLE=all`, the default) both halves run in one process that reports as
`norse-app`. **Prometheus cannot scrape them.** Every signal — traces, metrics
and logs — is **pushed over OTLP** to a collector, which fans it out to Tempo,
Prometheus and Loki. Grafana reads all three.

This document covers what is emitted, how to read it, and how to run the same
pipeline locally.

## Architecture

```
norse-app / norse-cms (Node, one OTLP/HTTP endpoint, no path)
  traces  /v1/traces   ─┐
  metrics /v1/metrics  ─┼──► https://otlp.c211.io
  logs    /v1/logs     ─┘         │
                                  ▼
                    Envoy (TLS + basic auth)
                                  │
                                  ▼
                      Grafana Alloy (`alloy-otlp`)
                                  │
              ┌───────────────────┼───────────────────┐
              ▼                   ▼                   ▼
            Tempo             Prometheus             Loki
          (traces)      (remote write, exemplars)   (logs)
              └───────────────────┼───────────────────┘
                                  ▼
                         Grafana (tempo, prometheus, loki)
```

- `OTEL_EXPORTER_OTLP_ENDPOINT` has **no path and no trailing slash**; the SDK
  appends `/v1/traces`, `/v1/metrics`, `/v1/logs`.
- Envoy terminates TLS, enforces basic auth, and forwards to Alloy. Alloy
  applies the `env` label, then exports traces → Tempo, metrics → Prometheus
  (remote write, exemplar-capable), logs → Loki.
- The Next.js **Edge** runtime only gets traces. Metrics, logs and the Node
  runtime instrumentation are Node-only and loaded via
  `import('./instrumentation.node')` from `register()` when
  `NEXT_RUNTIME === 'nodejs'`.

### URL privacy: three layers

The app does **not** avoid creating URL attributes that contain a query
string: Next.js sets `http.target = req.url` (query string included) on every
request span, `@vercel/otel` names a `fetch` span with the request URL and
writes the same URL to `http.url`, and raw `fetch` call sites (e.g.
`src/payload/utilities/keycloakAdmin.ts`) pass their query string through.
On exported spans the query string and fragment are removed in three layers
(logs take a different path — see layer 1):

1. **In-process, at span export.** Every span goes through
   `PrivacySpanExporter` (`src/lib/privacy-span-exporter.ts`): the span
   **name** and the `http.target`, `http.url`, `http.url.full`, `url.full` and
   URL-shaped `next.*` attributes are cut at the first `?` **or** `#`, and
   `url.query` is deleted. This layer protects the app even when
   `OTEL_EXPORTER_OTLP_ENDPOINT` points straight at Tempo. It only ever sees
   spans: it is the only layer that removes a bare `#fragment` from a **span**
   URL, and it removes nothing from a log record (there is no in-process log
   processor, only the OTLP `BatchLogRecordProcessor`).

   **Logs are scrubbed by different code.** In process, the scrubber is pino's
   URL serialiser — `stripUrlQueries` in `src/lib/url-privacy.ts`, wired as the
   `err`/`error` serialisers — which rewrites the error `message`, `stack`,
   `url` and `response.url` fields; `onRequestError` additionally runs its
   `errMessage` field through it. The other log barrier is the collector's
   redaction transform in layer 2. Neither one strips a bare `#fragment` from
   a non-error log field: a `#…` in `msg` or in any other field the error
   serialiser does not touch reaches Loki as written. The proxy's `edgeLog` is
   separate: it scrubs every string field with the same helpers and masks client
   addresses with `maskIpList`.
2. **Production collector, as a backstop.** Alloy's `privacy` transform
   (`otelcol.processor.transform` in the charts repo's `alloy-otlp`) repeats
   the span-name/URL-attribute work for anything that bypasses layer 1
   (`http.target`, `http.url`, `url.full`, span name), deletes `url.query`,
   and redacts `query=`, `q=`, `location=`, `coords=`, `lat=`/`lon=`/`lng=`,
   `key=`, `api_key=` and `token=` in log bodies and string attributes. Its
   `replace_pattern(…, "\\?.*$", "")` statements cut a span URL from the
   first `?` onward only, and its log statements only replace `key=value`
   values — a bare `#fragment` with no query string on a span is layer 1's
   job, and on a log it is no layer's.
3. **The local stack.** `observability/alloy/config.alloy` runs the same
   `privacy` transform statements as production (see
   [Local stack](#local-stack-composeyaml)), so a local trace or log carries
   the same data as the production one.

### What is instrumented

| Signal | Span / instrument | Where |
| --- | --- | --- |
| Traces | Next.js request/render/route spans (root span per request, RSC render spans, route-handler spans) | free once an OTel SDK is registered |
| Traces | `fetch <METHOD> <host><path-template>` for wrapped outgoing calls (`fetch <METHOD> <url>` for raw `fetch` calls); the query string is removed at export | `@vercel/otel` fetch instrumentation + `spanOptionsFor()` in `src/lib/telemetry/fetch.ts`; `propagateContextUrls` scoped to `API_URL` and `PAYLOAD_CMS_URL`; `PrivacySpanExporter` |
| Traces | `response.parse` (JSON parse, `response.body.size`, `server.address`, `url.path`) | `src/app/(app)/shared/lib/fetchWrapper.ts` |
| Traces | Redis client span per command (`db.system = redis`); `db.statement` keeps the command and key only | `@opentelemetry/instrumentation-ioredis`, `requireParentSpan: true`; clients connect under `ROOT_CONTEXT`, so the connect/reconnect handshake records no span; `ioredis` is in `serverExternalPackages` (a bundled copy is never patched) |
| Traces | Postgres client span per query (`norse-cms`, Payload's `pg` pool): no connect/pool spans, never bind values, SQL literals masked at export (see [Postgres query text](#postgres-query-text)) | `@opentelemetry/instrumentation-pg` in `src/instrumentation.node.ts` (`requireParentSpan`, `ignoreConnectSpans`, `enhancedDatabaseReporting: false`); `PrivacySpanExporter` |
| Traces | `arcjet.protect` (`url.path`, `arcjet.enforced`, `arcjet.conclusion`, `arcjet.decision_id`, `event_loop.utilization`, `arcjet.duration_ms`, `arcjet.reason_type` on a denial) | `src/lib/arcjet-page.ts` |
| Traces | `job <slug>` root span per Payload task run | `src/payload/jobs/tracedTask.ts` → `src/lib/telemetry/jobs.ts` |
| Metrics | `norse.*` application instruments | `src/lib/telemetry/*.ts` |
| Metrics | `nodejs.*` / `v8js.*` runtime instruments (event loop, GC, heap) | `@opentelemetry/instrumentation-runtime-node` |
| Logs | pino JSON on stdout **and** OTLP log records, correlated with `trace_id`/`span_id` | `src/lib/logger.ts` + `@opentelemetry/instrumentation-pino` |

Search text, location text, latitude/longitude pairs, client IP, cache keys,
full URLs with query strings, emails and user IDs are **never exported** in a
span attribute, a metric attribute or a log field. Span names and URL
attributes are scrubbed inside the process before export and again by the
collector (see [URL privacy](#url-privacy-three-layers) above), so the
attributes Next.js and `fetch` create at the source never reach Tempo,
Prometheus or Loki. The one exception is the opt-in, length-limited
`user_agent.original` root-span attribute, see
[Environment variables](#environment-variables).

### Postgres query text

drizzle sends `$1` parameters, but Payload writes some values into the SQL text
(JSON/richText field queries, `IN` lists of ids, unquoted for JSON fields). On
Postgres spans (`db.system` / `db.system.name` = `postgresql`)
`PrivacySpanExporter` therefore masks every `IN (...)` / `NOT IN (...)` list
whole and every string and number literal in `db.query.text` / `db.statement`
as `?` before export, so the query shape stays findable without its values. A
failed query's status message echoes input (`invalid input syntax for type
uuid: "…"`), so it is replaced by the fixed `postgres error`; the status code
stays. The production collector keeps this masked SQL on Postgres spans; every
other database (Redis included) keeps the command word only.

### Resource attributes → Prometheus labels

Derived once per process in `resourceAttributes()` (`src/instrumentation.node.ts`):

| Resource attribute | Prometheus |
| --- | --- |
| `service.name` = `norse-app` (public app, and `NORSE_ROLE=all`) or `norse-cms` (`NORSE_ROLE=cms` or a `NORSE_BUILD=cms` image), set by `serviceNameForRole()` in `src/instrumentation.ts` | `job="norse-app"` / `job="norse-cms"` |
| `service.instance.id` = `os.hostname()` (random UUID if empty) | `instance` |
| `deployment.environment.name` (`production` \| `dev` \| `local`, `unknown` when unset) | `env` (datapoint attribute, set by the collector's `transform`) |
| `host.name`, `process.creation.time`, `service.version` | labels on `target_info` |
| `norse.deployment` = `multi-tenant` (default) \| `mboa`, from `NORSE_DEPLOYMENT`: which App Platform app the process belongs to (both run `norse-app` and `norse-cms` under the same names); `unknown` for a value that is not a short slug | `deployment` (datapoint attribute, set by the collector's `transform`); `deployment` in Tempo span metrics; Loki index label `norse_deployment` |
| `cloud.provider=digitalocean`, `cloud.platform=digitalocean_app_platform`, `cloud.region` (`CLOUD_REGION`, default `sfo3`) | labels on `target_info` |

These are merged over `@vercel/otel`'s defaults, which would otherwise label
every process `cloud.provider=vercel`; `vercel.runtime` is removed
(`process.runtime.name` carries the runtime). Edge-runtime spans do not run
`instrumentation.node.ts` and keep the `@vercel/otel` defaults.

`job`, `env` and `instance` are what every query below filters on. The name
covers traces, metrics and logs alike, and prod and dev share it. `norse-api`
reports `job="norse-api"` with the same `env` convention, so one dashboard
query can cover all services. The queries below use `job="norse-app"`; use
`job="norse-cms"` for the CMS.

## Sampling

Sampling is decided **once per request, in this process**:

```ts
// src/lib/telemetry/sampler.ts
traceSampler: new HealthCheckDroppingSampler(
  new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(ratio) }),
)
```

- **The ratio** is `OTEL_TRACES_SAMPLER_ARG`, a number in `[0, 1]`. Unset,
  empty or invalid falls back to **`0.1`** (never `1`) and `register()` logs
  `OTEL_TRACES_SAMPLER_ARG is unset or invalid: sampling at the default ratio`.
  The `Initialized telemetry` log line reports the ratio in effect as
  `traceSamplerArg`, a number (`0.1`), not the raw variable.
- **Health checks are never traced.** A server root span whose `http.target`
  path is `<base path>/api/health` or `<base path>/api/healthz` (optional
  trailing `/`, query, fragment or origin; the base path is
  `NEXT_PUBLIC_CUSTOM_BASE_PATH`, e.g. MBOA's `/adresources`) gets
  `NOT_RECORD`, so the whole trace, Redis and Postgres children included, is
  dropped. The match is anchored: `/en/api/health` or `/admin/api/health`
  (catch-all routes) are traced as usual. DO App Platform probes every
  instance on its health check period (10 s for Norse); at `1` that was a
  trace per instance every 10 s. Norse API excludes its `/health` the same
  way (`ignoreIncomingRequestHook`). Side effect: work a health request
  starts for the process (for example Payload's lazy init when `/api/healthz`
  is the first request on a CMS instance) is not traced either.

- **Norse is the trace root.** Incoming `traceparent` is deliberately ignored:
  `InjectOnlyTraceContextPropagator` (`src/instrumentation.ts`) overrides
  `extract()` to return the context unchanged. Requests arrive with a
  `traceparent` added by DO App Platform / Cloudflare whose parent span never
  reaches our Tempo; continuing it produced rootless, hours-long traces and
  let the upstream flag decide sampling. It still **injects** on outgoing
  calls to the Norse API and the CMS internal API.
- **One exception: app → CMS.** `norse-app` calls `norse-cms` over the
  internal network (`PAYLOAD_CMS_URL`, e.g. `http://norse-cms:8080`), always
  with `x-internal-api-key` (`PAYLOAD_API_ROUTE_SECRET`), and injects
  `traceparent` on those calls. A process that serves the CMS (role `cms`, or
  `all` with the secret set) registers `InternalCallerTraceContextPropagator`,
  which continues the incoming trace **only** when that key matches
  (constant-time compare), so CMS spans and their Postgres spans sit under the
  app request. Public CMS traffic (`/admin`, Payload REST, anything through DO
  App Platform / Cloudflare) has no key and still starts a new root. The
  public app never trusts incoming context.
- **Production:** `norse-app` samples 10% (`OTEL_TRACES_SAMPLER_ARG=0.1`).
  `norse-cms` may run `1`: every app → CMS call carries the app's decision
  (`-01`, or `-00` for an unsampled request, see below), so the CMS ratio
  only applies to CMS-rooted traffic (admin, jobs, public Payload REST).
  Dev may run `1` on both.
- `TraceIdRatioBasedSampler` is a pure function of `(traceId, ratio)`, and
  `ParentBasedSampler` honours a parent's decision instead of re-deciding. So
  the ratio is **not** something the two services must keep in sync.
- **`-01` / `-00` to norse-api.** `@vercel/otel` injects `traceparent` only for
  spans it sampled (`-01`). For an unsampled request the span does not exist,
  so `injectTraceparent()`
  (`src/lib/telemetry/fetch.ts`) injects the active (unsampled) context itself,
  producing `…-00`, and never overwrites a header that is already present.
  Either way norse-api receives a parent decision and never re-roots a Norse
  request. Calls to the CMS internal API do the same: `cmsRequest()`
  (`src/lib/cms/client.ts`) injects the active context, so an unsampled app
  request reaches the CMS as `-00` instead of starting a CMS root. Norse-api's own `ParentBasedSampler` follows it.
- A non-Norse caller that hits `norse-api` directly still gets sampled by the
  API's own root ratio; that is out of scope here.

Timers do not keep a request's context. Anything long-lived leaves it when it
starts: the crawler-traffic flush timer runs under `ROOT_CONTEXT`
(`src/lib/crawler-traffic-counter.ts`), the Redis clients connect under
`ROOT_CONTEXT` (`src/cacheService.ts`: ioredis keeps the context its socket
was created in, so every reconnect handshake and its logs would otherwise
join the first request that touched the cache, for the life of the process),
and Payload job handlers run inside
`inNewTrace()` (`src/payload/jobs/tracedTask.ts`). Use `inNewTrace` from
`src/lib/tracing.ts` for new background work.

### Finding the cause of a rootless trace

Open the trace and look at its topmost span:

- **`norse-api` spans only** — the API recorded a request whose parent never
  arrived. Either a caller sent it `traceparent` directly, or the `norse-app`
  span was lost on export.
- **A `norse-app` span named after the request method, with a parent span ID**
  — an inbound `traceparent` from a build older than the propagator above.
- **`norse-cms` spans whose parent never arrived** — the app's span was lost
  on export. A CMS request without the internal key starts its own root and is
  never rootless.
- **`connect`, `client`, `auth`, `info` Redis spans minutes after the request
  ended** — a Redis client created inside a request (see above); they are
  ioredis reconnects. Create clients under `ROOT_CONTEXT`.
- **A `fetch …` or `job …` span in a trace older than the search window** — a
  timer that kept a request's context. The root exists but falls outside the
  range Grafana searched; widen the range.
- **A mix, only under load** — `BatchSpanProcessor` drops spans once its
  2048-span queue is full, without logging at the default level. Raise
  `OTEL_BSP_MAX_QUEUE_SIZE` or lower the sampling ratio.

## Environment variables

Final set for **both** App Platform apps, on **both** components
(`norse-app` and `norse-cms`). The dev app uses
`DEPLOYMENT_ENVIRONMENT=dev` (and may keep `OTEL_TRACES_SAMPLER_ARG=1`); prod
uses `production`, `0.1` on `norse-app` and may use `1` on `norse-cms`. Secrets are provisioned in App Platform, never in
the repo:

```
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp.c211.io
OTEL_EXPORTER_OTLP_USERNAME=<secret>
OTEL_EXPORTER_OTLP_PASSWORD=<secret>
OTEL_TRACES_SAMPLER_ARG=0.1        # unset = 0.1; dev and prod norse-cms may use 1
DEPLOYMENT_ENVIRONMENT=production   # or dev
NORSE_DEPLOYMENT=mboa               # MBOA apps only; unset = multi-tenant
APP_VERSION=${_self.COMMIT_HASH}    # App Platform bindable variable; verify the name
OTEL_ATTRIBUTE_VALUE_LENGTH_LIMIT=512
# remove: OTEL_SERVICE_NAME, OTEL_PROPAGATORS, PROMETHEUS_TOKEN
```

When `DEPLOYMENT_ENVIRONMENT` is unset or empty the resource attribute is
`unknown` (never guessed as production) and `register()` logs
`DEPLOYMENT_ENVIRONMENT is not set: telemetry is labelled unknown`.

Also honoured by the code, when set:

| Variable | Effect |
| --- | --- |
| `OTEL_EXPORTER_OTLP_HEADERS` | Set **by the app** at startup: `OTEL_EXPORTER_OTLP_USERNAME`:`OTEL_EXPORTER_OTLP_PASSWORD` become `Authorization=Basic …` (URL-encoded). Do not set it by hand; any existing non-`Authorization` entries are preserved. |
| `OTEL_METRICS_EXPORTER=none` | Disables metrics entirely (no reader, no runtime instrumentation, no `norse.*` instruments). Used when the collector cannot accept metrics yet. |
| `OTEL_LOGS_EXPORTER=none` | Disables OTLP logs (pino still logs JSON to stdout). Used when the collector cannot accept logs yet. |
| `OTEL_ATTRIBUTE_VALUE_LENGTH_LIMIT` | Positive integer; caps `user_agent.original` on the root span. Recommended `512`. |
| `OTEL_ROOT_SPAN_EXTRAS=1` | Opt-in: on the **root** span only, sets `server.address` (Host header) and a length-limited `user_agent.original` (`src/proxy.ts`). |
| `NEXT_PUBLIC_LOG_LEVEL` | pino level (`debug` in development, `info` otherwise, by default). |
| `API_URL` | Scope for `traceparent` injection. Without it a warning is logged and no header reaches norse-api. |
| `PAYLOAD_CMS_URL` | On `norse-app`: the CMS internal API, also in the `traceparent` injection scope. |
| `PAYLOAD_API_ROUTE_SECRET` | On the CMS: the `x-internal-api-key` value. Only when it is set does the CMS continue an incoming trace (from a caller that sends the key). |
| `NORSE_DEPLOYMENT` | `norse.deployment` resource attribute. Set `mboa` on both MBOA components (dev and prod); leave unset on the multi-tenant apps (`multi-tenant`). |
| `CLOUD_REGION` | `cloud.region` resource attribute; defaults to `sfo3`. |
| `NORSE_ROLE` / `NORSE_BUILD` | Choose the role, and with it `service.name` (`norse-cms` for `cms`, `norse-app` otherwise). |

Removed / do not set: `OTEL_SERVICE_NAME` (the service name follows the
role; if set, it overrides that name; prod and dev are the same service, told
apart by `env`),
`OTEL_PROPAGATORS` (code-level `propagators` overrides it and baggage is not
used), `PROMETHEUS_TOKEN` and the old `/api/metrics` scrape endpoint,
`NEXT_OTEL_FETCH_DISABLED` (the app no longer sets it; `@vercel/otel` sets it in
its own fetch instrumentation).

If `OTEL_EXPORTER_OTLP_ENDPOINT` is unset, `register()` logs
`Tracing disabled: OTEL_EXPORTER_OTLP_ENDPOINT not set` and returns; the app
runs normally. A wrong endpoint or password never breaks requests: every setup
step is isolated and a broken signal is reported once with
`telemetry setup failed; continuing without that signal`.

## Metrics

The Alloy Prometheus exporter converts OTLP names with `add_metric_suffixes`
on (its default): dots become underscores, counters get `_total`, histograms
become `_bucket`/`_sum`/`_count`, and units become suffixes (`s` → `_seconds`,
`By` → `_bytes`, `1` → `_ratio`; a `{…}` unit adds none). Every sample also
carries `otel_scope_name`/`otel_scope_version`.

The OTel instrument name is the source of truth in code; the **Prometheus
name** is what you query.

### Application metrics

| OTel instrument | Prometheus name | Type | Labels | Source |
| --- | --- | --- | --- | --- |
| `norse.downstream.requests` | `norse_downstream_requests_total` | counter | `dependency`, `operation`, `outcome` | `src/lib/telemetry/dependency.ts` |
| `norse.downstream.duration` | `norse_downstream_duration_seconds` (`_bucket`/`_sum`/`_count`) | histogram (s) | `dependency`, `operation`, `outcome` | `src/lib/telemetry/dependency.ts` |
| `norse.response.parse.size` | `norse_response_parse_size_bytes` | histogram (By) | `dependency`, `operation` | `src/lib/telemetry/dependency.ts` |
| `norse.arcjet.decisions` | `norse_arcjet_decisions_total` | counter | `conclusion`, `enforced`, `reason_type`, `route`, `host`, `aj_signals_present`, `client_class`, `signal_count` | `src/lib/telemetry/arcjet.ts` |
| `norse.arcjet.request_signals` | `norse_arcjet_request_signals_total` | counter | `signal`, `host`, `route`, `served` | `src/lib/telemetry/arcjet.ts`; signals in `src/lib/arcjet/signals.ts`, see "Request signals" below |
| `norse.arcjet.bot_identities` | `norse_arcjet_bot_identities_total` | counter | `kind`, `evidence`, `conclusion`, `enforced`, `host`, `route`, `aj_signals_present` | `src/lib/telemetry/arcjet.ts`; one sample per decision with an Arcjet bot identity (`identity` on the bot reason) |
| `norse.arcjet.served_denied` | `norse_arcjet_served_denied_total` | counter | `host`, `route` | `src/lib/telemetry/arcjet.ts` (DENIED_NOT_ENFORCED that was still served) |
| `norse.arcjet.burst_active` | `norse_arcjet_burst_active` | observable gauge | `host` | `src/lib/telemetry/arcjet.ts` (1 while this instance has the host in burst mode) |
| `norse.arcjet.rule_results` | `norse_arcjet_rule_results_total` | counter | `rule`, `mode` (`LIVE`\|`DRY_RUN`), `outcome` (`match`\|`undetermined`\|`error`), `conclusion` (of the decision), `enforced`, `host`, `human_hint` (`signals`\|`returning`\|`same_origin`\|`none`) | `src/lib/telemetry/arcjet.ts`; rule names and outcomes in `src/lib/arcjet/rule-results.ts`, see [bot-protection.md](/docs/bot-protection.md) ("Rules") |
| `norse.print.requests` | `norse_print_requests_total` | counter | `host`, `conclusion`, `enforced` | `src/lib/telemetry/arcjet.ts` |
| `norse.endpoint.refusals` | `norse_endpoint_refusals_total` | counter | `endpoint` (`EndpointName`), `reason` (`tenant`\|`login`\|`limit`\|`bot`), `host` (`unknown` for reason `tenant`) | `src/lib/telemetry/endpoint.ts`, see [public-endpoint-protection.md](/docs/public-endpoint-protection.md) |
| `norse.page.requests` | `norse_page_requests_total` | counter | `host`, `route_group` (Arcjet's routes plus `landing`, `pageRouteGroup` in `src/lib/telemetry/page-route.ts`), `returning` | `src/proxy.ts` |
| `norse.requests` | `norse_requests_total` | counter | `crawler` (the bot the User-Agent names, or `none`), `tenant`, `host` (both `unknown` until the host is resolved to a tenant), `outcome` | `src/lib/telemetry/requests.ts`, from `src/lib/load-shed/http-hook.ts`; see "Who requests what" |
| `norse.requests.routes` | `norse_requests_routes_total` | counter | `crawler`, `route_group`, `outcome` | same |
| `norse.load_shed` | `norse_load_shed_total` | counter | `limit` (`concurrency`\|`minute`\|`landing_minute`\|`bot_concurrency`\|`bot_minute`), `tenant` (id or `unknown`) | `src/lib/load-shed/report.ts` |
| `norse.load_shed.in_flight` | `norse_load_shed_in_flight` | observable gauge | `tenant` (id or `unknown`) | `src/lib/load-shed/http-hook.ts` |
| `norse.load_shed.bots_in_flight` | `norse_load_shed_bots_in_flight` | observable gauge | `lane` (`search_engine`\|`bot`) | `src/lib/load-shed/http-hook.ts` |
| `norse.search.requests` | `norse_search_requests_total` | counter | `api`, `surface` (`landing` for a landing page's own search, else `search`), `cache_hit`, `limit` | `src/lib/telemetry/search.ts` |
| `norse.cache.requests` | `norse_cache_requests_total` | counter | `feature` (cache key prefix, e.g. `search_results`), `outcome` (`memory`\|`redis`\|`miss`\|`refresh`) | `src/lib/telemetry/cache.ts`, one per `withCache` call ([caching.md](/docs/caching.md#metrics)) |
| `norse.cache.writes` | `norse_cache_writes_total` | counter | `feature`, `compressed` | `src/lib/telemetry/cache.ts`, one per Redis write |
| `norse.cache.written_bytes` | `norse_cache_written_bytes_total` | counter (bytes) | `feature`, `compressed` | `src/lib/telemetry/cache.ts`, stored size after gzip |
| `norse.jobs.runs` | `norse_jobs_runs_total` | counter | `task`, `result` | `src/lib/telemetry/jobs.ts` |
| `norse.jobs.duration` | `norse_jobs_duration_seconds` | histogram (s) | `task`, `result` | `src/lib/telemetry/jobs.ts` |
| `norse.jobs.last_success` | `norse_jobs_last_success_seconds` | observable gauge (s, unix time) | `task` | `src/lib/telemetry/jobs.ts` |
| `norse.process.active_resources` | `norse_process_active_resources` | observable gauge | `type` | `src/instrumentation.node.ts` |

Label values are fixed enums; nothing derived from a request (IDs, search
text, user agent, IP, client signature, tenant ID) is a label. The
exceptions are `host` on the Arcjet, print, endpoint, page and request metrics (about
60 tenant hosts), and `tenant` and `crawler` (a fixed catalog) below:

- `dependency`: `norse_api`, `arcjet`, `redis`, `payload_api`, `keycloak`,
  `umami`, `ems`, `webhook`, `translation`, `other`
- `operation`: per dependency, from the fixed list in
  `src/lib/telemetry/dependency.ts` (e.g. `search_v1`, `search_v2`, `search_v2_pins`,
  `resource_get`, `decide`, `get`/`set`/`incr`/`del`/`multi`, `tenant_basic_config`,
  `auth_session`, `token`, `share`, `alert`, `azure`); anything unknown maps to
  `other`
- `outcome`: `ok` \| `timeout` \| `error`
- `conclusion`: `ALLOW`, `CHALLENGE`, `DENY`, `DENIED_NOT_ENFORCED`, `ERROR`,
  `THREW`, `SKIPPED`, `NO_CLIENT_IP`
- `enforced`, `cache_hit`, `returning`, `aj_signals_present`, `served`: `"true"` \| `"false"`
- `client_class`: `allowed_bot` \| `denied_bot` \| `unidentified` \| `unknown`
- `signal_count`: `0` \| `1` \| `2` \| `3+`
- `signal`: the 12 names in `REQUEST_SIGNALS` (`src/lib/arcjet/signals.ts`)
- `route` / `route_group`: `search`, `resource`, `details`, `print`, `pins`,
  `v2search`, `titles`, `sms`, `ai`, `other`; `route_group` of `norse_page_requests_total` also has `landing`
  (a `/{topic}/{place}` path with or without a locale prefix, the topic not
  a reserved first segment; shape only, so an unknown two-segment path
  counts too). Topic hubs stay `other`.
- `reason_type`: Arcjet's reason (`BOT`, `FILTER`, `RATE_LIMIT`, `ERROR`, ...)
  or `THREW`, `NO_CLIENT_IP`, `none`
- `kind` (bot identities): `AI_AGENT` \| `AI_CRAWLER` \| `AUTOMATION` \| `OTHER`
- `evidence` (bot identities): `UNVERIFIED` \| `FINGERPRINT` (Advanced Signals browser checks failed) \| `IP` \| `SIGNATURE`
- `limit`: `le25` \| `le50` \| `gt50` (page size; 25 is the default) on
  `norse_search_requests_total`; `concurrency` \| `minute` \| `landing_minute` \|
  `bot_concurrency` \| `bot_minute` on `norse_load_shed_total`
- `crawler` (request metrics only): a label of the bot catalog
  ([bot-policy.md](/docs/bot-policy.md)) or `none`
- `tenant` (load-shed and request metrics only): the tenant id the proxy resolved, or
  `unknown`. Another exception to the rule above: it is bounded by the number
  of tenants (an unresolved host is never a label), and per-tenant shedding is
  the point of the metric.
- `result` (jobs): `success` \| `failed` \| `noop`

Notes on semantics:

- `norse_downstream_duration` is measured **in this process**, so it includes
  our event-loop delay. Its buckets are
  `0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10` — identical to
  the API's `norse_downstream_duration_seconds`, so one dashboard query works
  for both services.
- `404` for `norse_api`/`resource_get` is `ok` ("no such resource" is a valid
  answer); other `4xx`/`5xx`, network failures and JSON parse failures are
  `error`; `TimeoutError`/`AbortError`/`Command timed out` are `timeout`.
  `fetchWrapper` calls that turn an error into `null` are classified **before**
  that.
- `SKIPPED` and `NO_CLIENT_IP` Arcjet decisions record nothing downstream (no
  call happened); they do increment `norse_arcjet_decisions_total`.
- `norse_jobs_last_success_seconds` only moves on `success`; `noop`
  (`deliverScheduledPdfs` outside its delivery hour) does not count.
- `norse_process_active_resources` reads `process.getActiveResourcesInfo()` at
  collection time; it keeps the ten most common `type` values and sums the rest
  into `type="other"`.

### Who requests what

`norse_requests_total` answers which bot came when, to which tenant, and what
it got, for **every** `GET`/`HEAD` of a page and of `/api/search-pins` and
`/api/v2-search`. It is counted at the HTTP level when the response closes,
so requests refused before Next.js or Arcjet see them are in it, and so are
pages without bot protection (home, topics) and requests served while Arcjet
failed. `robots.txt`, sitemaps, assets and other API routes are not counted.

| `outcome` | Meaning |
| --- | --- |
| `served` | 2xx or 304 |
| `redirect` | 3xx |
| `blocked` | 401 or 403: for a bot, bot protection (policy or per-IP limit) |
| `rate_limited` | 429 from a per-minute limit (`bot_minute`, `minute`, `landing_minute`) |
| `busy` | 429 from an in-flight limit (`bot_concurrency`, `concurrency`) |
| `client_error` | any other 4xx: not found, gone |
| `error` | 5xx |
| `aborted` | the client left before the response finished |

- `crawler` comes from the User-Agent and is not verified, so a fake
  Googlebot counts as Googlebot. `none` is people **and** clients that look
  like a browser: a burst there is a scraper in disguise.
- Route and tenant are in separate counters to keep the number of series
  down. `norse.requests` may hold 10,000 label sets per instance (a view in
  `src/instrumentation.node.ts`; the SDK default is 2,000). Past that, new
  ones are merged into `otel_metric_overflow="true"`.
- Resolution is the 60 s export. For single requests with their path, use the
  `arcjet_decision` records; for months of history per hour, the Crawler
  traffic widget ([blocked-traffic-analytics.md](/docs/blocked-traffic-analytics.md)).

```promql
# requests a minute per bot on one site, whatever the answer
sum by (crawler) (rate(norse_requests_total{host="search.example.org", crawler!="none"}[5m])) * 60

# top 10 bot and tenant pairs by refused requests, last hour
topk(10, sum by (crawler, host) (increase(norse_requests_total{crawler!="none", outcome=~"blocked|rate_limited|busy"}[1h])))

# is Google being turned away?
sum by (host, outcome) (increase(norse_requests_total{crawler=~"GOOGLE_CRAWLER.*", outcome!="served"}[1h]))

# what each bot reads
sum by (crawler, route_group) (increase(norse_requests_routes_total{crawler!="none"}[1h]))

# label sets lost to the limit (should be empty)
norse_requests_total{otel_metric_overflow="true"}
```

### Request signals

`src/lib/arcjet/signals.ts`. Exact counts of header patterns that the
`arcjet_decision` records only sample: a new bot pattern is a PromQL query
over these metrics, not a code change. Computed once per decision from the
client headers (`requestFeatures`), also for failed decisions.

| Signal | Means |
| --- | --- |
| `ua_ch_version_mismatch`, `ua_ch_platform_mismatch`, `chromium_brand_with_chrome_ua`, `headless`, `browser_ua_without_sec_fetch`, `browser_ua_without_accept_language`, `referer_path_empty`, `referer_with_fetch_site_none` | the header checks (`computeHeaderChecks`, see `checks` under "arcjet_decision") |
| `echoed_cache_control` | a request `cache-control` with a directive only a response carries (`public`, `private`, `s-maxage`, `must-revalidate`, `proxy-revalidate`, `stale-while-revalidate`): the client copies response headers into its requests |
| `direct_navigation` | `sec-fetch-site: none` and no referer: typed, bookmarked, or opened from another app |
| `returning` | our session cookie (`client_returning`) |
| `aj_signals` | the Arcjet Signals cookie |

- `norse_arcjet_request_signals_total`: one sample per signal of a request.
  `served` is `false` only for a 403.
- `signal_count` on `norse_arcjet_decisions_total`: the request's signals
  without `returning` and `aj_signals` (evidence of a person, not of a
  bot), bucketed. A real browser has 0; bots usually show 2 or more.
- `client_class` on `norse_arcjet_decisions_total` (`clientClassOf`):
  `denied_bot` (a denied bot name), `allowed_bot` (an allowed bot other
  than `ARCJET_SIGNALS`), `unidentified` (no bot named, including
  rate-limited requests), `unknown` (no decision: `ERROR`, `THREW`,
  `SKIPPED`, `NO_CLIENT_IP`).

```promql
# unidentified clients with 2+ bot signals, served, per host
sum by (host) (rate(norse_arcjet_decisions_total{client_class="unidentified", signal_count=~"2|3\\+", conclusion=~"ALLOW|DENIED_NOT_ENFORCED|ERROR|THREW"}[15m])) * 60

# share of a host's served requests with a signal
sum by (signal) (rate(norse_arcjet_request_signals_total{host="search.example.org", served="true"}[1h]))
  / scalar(sum(rate(norse_arcjet_decisions_total{host="search.example.org", conclusion!="DENY"}[1h])))
```

### Runtime metrics

Registered by `new RuntimeNodeInstrumentation({ monitoringPrecision: 10 })`:

| Prometheus name | Type | Labels / unit |
| --- | --- | --- |
| `nodejs_eventloop_utilization_ratio` | gauge | ratio 0–1 of time the loop was busy since the previous collection |
| `nodejs_eventloop_time_seconds_total` | observable counter | `nodejs_eventloop_state` = `active` \| `idle` |
| `nodejs_eventloop_delay_{min,max,mean,stddev,p50,p90,p99}_seconds` | gauge | event-loop delay histogram percentiles |
| `v8js_gc_duration_seconds_bucket` | histogram | `v8js_gc_type` (`major`, `minor`, `incremental`, `weakcb`) |
| `v8js_memory_heap_used_bytes` | gauge | `v8js_heap_space_name` |
| `v8js_memory_heap_space_available_size_bytes` | gauge | `v8js_heap_space_name` |
| `v8js_memory_heap_space_physical_size_bytes` | gauge | `v8js_heap_space_name` |
| `v8js_memory_heap_space_size_bytes` | observable up/down counter | `v8js_heap_space_name` |

The same instrumentation also exports `v8js.resource.active` (`{resource}`
unit, `v8js.resource.type` attribute); it overlaps with
`norse_process_active_resources` and is not used by dashboards.

### Useful queries

```promql
# one series per container, per environment; target_info carries the environment
# as the resource-derived deployment_environment_name label, not `env`
count by (instance) (target_info{job="norse-app", deployment_environment_name="dev"})

# downstream outcomes
sum by (dependency, operation, outcome) (rate(norse_downstream_requests_total{job="norse-app", env="dev"}[5m]))

# downstream p95, comparable with norse-api
histogram_quantile(0.95, sum by (le, dependency) (rate(norse_downstream_duration_seconds_bucket{job="norse-app", env="dev"}[5m])))

# Arcjet
sum by (conclusion, enforced) (rate(norse_arcjet_decisions_total{job="norse-app", env="dev"}[5m]))
sum(rate(norse_arcjet_decisions_total{conclusion=~"ERROR|THREW"}[5m]))
  / sum(rate(norse_arcjet_decisions_total{conclusion!~"SKIPPED|NO_CLIENT_IP"}[5m]))

# search (no query text anywhere in these labels)
sum by (cache_hit, limit) (rate(norse_search_requests_total{job="norse-app", env="dev"}[5m]))

# event loop
max by (instance) (nodejs_eventloop_delay_p99_seconds{job="norse-app", env="production"})
max by (instance) (nodejs_eventloop_utilization_ratio{job="norse-app", env="production"})
```

Metrics are exported every 60 s with a cumulative temporality and a 10 s
timeout; a single broken export does not stop the reader.

## Logs

pino writes one JSON object per line to **stdout** (visible in DigitalOcean's
log viewer) and the same record goes to the Logs SDK → OTLP → Loki. The pino
instrumentation adds log correlation, so every line carries the IDs of the
active span.

| Field | Meaning |
| --- | --- |
| `level` | `debug` \| `info` \| `warn` \| `error` … (string label) |
| `time` | ISO 8601 timestamp |
| `env` | `NODE_ENV` |
| `module` | `createLogger('<module>')` — e.g. `instrumentation`, `arcjet` |
| `event` | Stable event name on structured lines (see below) |
| `msg` | Human-readable message |
| `trace_id`, `span_id`, `trace_flags` | Added by the pino instrumentation; `trace_id` opens the trace in Tempo when it was sampled |
| `err` / `error` | Serialized error (`name`, `message`, `stack`) |

Events worth knowing:

| `event` | Level | Fields |
| --- | --- | --- |
| `arcjet_no_client_ip` / `arcjet_no_client_ip_sampled_out` | debug | `host`, `pathName`, `ipSrc`, `doConnectingIp`, `forwardedFor` (masked), `headers?` (redacted) |
| `arcjet_sdk` | warn/error | Arcjet SDK warnings and errors (its debug/info go to OTel only, scope `arcjet-sdk`) |
| `request_error` | error | `routePath`, `routeType`, `method`, `digest`, `errName`, `errMessage` — never `request.path`, which can contain a query string |
| — | info/error | `Initialized telemetry` (`endpoint`, `traceSamplerArg` = the ratio in effect, `basicAuth`, `metrics`, `logs`) and `telemetry setup failed; continuing without that signal` (`signal`, `err`) |
| — | warn | `OTEL_TRACES_SAMPLER_ARG is unset or invalid: sampling at the default ratio` (`reason`: `unset` \| `invalid`, `ratio`) |

The fields above live in the JSON line body (query them with `| json`). Loki
labels the stream `service_name="norse-app"` (`"norse-cms"` for the CMS; the
OTLP `service.name`) and, in
production, `env` (the collector's resource attribute, indexed by
`otlp_config.resource_attributes`); everything else arrives as structured
metadata. Typical queries:

```logql
{service_name="norse-app"} | json | trace_id != ""
{service_name="norse-app"} | event="arcjet_decision" | conclusion=~"ERROR|THREW"
  | line_format "{{.duration_ms}} {{.event_loop_utilization}} {{.service_instance_id}}"
{service_name="norse-app"} | json | event="request_error"
```

Search text must never appear: the query
`{service_name="norse-app"} |~ "query=" != "query=REDACTED"` returns nothing.
The `!=` is required because the collector's redaction (layer 2) rewrites a
leaked `query=…` to `query=REDACTED`, so without it a caught leak would look
like a clean result.

## arcjet_decision

One OTel log record per logged Arcjet decision (`body` and `event` =
`arcjet_decision`, logger `norse-app.arcjet`), emitted through the OTel Logs
API inside the `arcjet.protect` span: **OTLP → Loki only, never pino or
stdout**. The Logs SDK attaches that span's `trace_id`, `span_id` and `flags`
(`"1"` = the trace is stored in Tempo; absent for the ~75% not sampled, where
`decision_id` still finds the request in Arcjet). No-op when
`OTEL_LOGS_EXPORTER=none`; never throws. Code:
`src/lib/arcjet/decision-record.ts`, `src/lib/telemetry/arcjet-decision-log.ts`.

`arcjet.protect` is a child of the request's render span on both paths
(awaited on enforced hosts, inside `after()` on observe-only hosts) and in
the print action; don't change how its context is propagated.

### Fields (flat, snake_case; all structured metadata)

| Group | Fields |
| --- | --- |
| Decision | `decision_id`, `conclusion`, `enforced`, `reason_type`, `denied_bots`, `allowed_bots`, `bot_verified`, `bot_spoofed`, `bot_kind`, `bot_id`, `bot_operator`, `bot_evidence`, `bot_identity_spoofed`, `bot_delegated` (Arcjet's primary bot identity, SDK 1.16+; `bot_kind=AUTOMATION` with `bot_evidence=FINGERPRINT` is the Advanced Signals verdict, reported even while `ARCJET_SIGNALS` is allowed), `ttl`, `rule_results` (`rule:mode:outcome`, comma-joined; matched, undetermined or failed rules only), `error_type`, `error_message`, `duration_ms`, `event_loop_utilization`, `burst`, `sampled_out_since_last` |
| Request | `host`, `tenant_id`, `route` (`search`, `resource`, `details`, `print`, `pins`, `v2search`, `titles`, `sms`, `ai`), `method`, `url_path` (never the query), `locale`, `query_keys` (sorted key names only), `is_rsc`, `is_prefetch`, `is_server_action` |
| Print only | `ids_requested`, `ids_unique` |
| Client headers (values, ≤256 chars; `accept-language` ≤64) | `h_user_agent`, `h_accept`, `h_accept_language`, `h_accept_encoding`, `h_sec_ch_ua`, `h_sec_ch_ua_mobile`, `h_sec_ch_ua_platform`, `h_sec_fetch_site`, `h_sec_fetch_mode`, `h_sec_fetch_dest`, `h_sec_fetch_user`, `h_upgrade_insecure_requests`, `h_priority`, `h_dnt`, `h_sec_gpc`, `h_cache_control`, `h_pragma`, `h_via`, `h_x_requested_with`. Quality weights are written `q:0.9` (not `q=0.9`), because the collector's backstop redacts any `q=` value. The `h_` prefix keeps them clear of the collector's deleted keys |
| Client headers (shape) | `h_names` (sorted names of every client header), `h_count`, `h_unknown` (names not in the value list and not known/transport headers) |
| Referer shape (from the **raw** string) | `ref_present`, `ref_host`, `ref_same_host`, `ref_scheme`, `ref_path_empty` (`^https?://[^/?#]+$`: Arcjet's tell for the rotating-IP bot), `ref_path_root`, `ref_has_query`, `origin_present`, `origin_same_host` |
| Client state | `client_returning` (from the proxy; on `/api/*` routes, which skip the proxy, from the request's own `session-id` cookie), `aj_signals_present` |
| IP reputation (Decide API; absent without it) | `ip_hosting`, `ip_vpn`, `ip_proxy`, `ip_relay`, `ip_tor`, `ip_asn_name`, `ip_country` |
| Network | `client_net` (/16 IPv4, /48 IPv6). Optional `client_ip_hash`: HMAC-SHA256 with `ARCJET_LOG_IP_HASH_KEY` + UTC date (rotates daily), 12 hex chars, only when that key is set (needs privacy sign-off) |
| Fingerprint | `client_signature`: 12 hex chars of SHA-256 over UA family + major, `sec-ch-ua` brands, platform, `accept-language`, `accept`, `accept-encoding`, the `sec-fetch-*` tuple, the referer-shape flags and `h_names`. Stable across IPs and minor versions |
| Helper checks | `checks` (comma-joined, `computeHeaderChecks`): `ua_ch_version_mismatch`, `ua_ch_platform_mismatch`, `chromium_brand_with_chrome_ua`, `headless`, `browser_ua_without_sec_fetch`, `browser_ua_without_accept_language`, `referer_path_empty`, `referer_with_fetch_site_none`. Helpers only; the bot report finds patterns from the raw features |

**Never logged:** the full IP, the referer or origin path or query, any query
value, cookie values, `authorization`, `x-api-key`, the request body. Header
order and TLS fingerprints (JA3/JA4) are not available in Next.

### Sampling (`src/lib/arcjet/decision-sampling.ts`, per instance)

| Case | Logged |
| --- | --- |
| `route=print` | every call |
| ALLOW / CHALLENGE | when its trace is sampled, plus every ALLOW for a host in burst mode (≤ `ARCJET_BURST_LOG_PER_MIN`, default 300/min) |
| DENY / DENIED_NOT_ENFORCED | ≤ `ARCJET_LOG_DENY_PER_MIN` (default 5) per minute per (`reason_type`, `denied_bots`), with `sampled_out_since_last` |
| ERROR / THREW / NO_CLIENT_IP | ≤ 20 per minute |
| a DRY_RUN rule matched, or a rule was undetermined or failed (on an otherwise unlogged ALLOW) | ≤ 20 per minute per (route, rule, outcome) |
| Advanced Signals flagged automation (`bot_kind=AUTOMATION`, `bot_evidence=FINGERPRINT`) on an otherwise unlogged decision | ≤ 20 per minute per route (key `<route>:signals:automation`); exact counts in `norse_arcjet_bot_identities_total` |
| overall | hard cap `ARCJET_LOG_MAX_PER_MIN` (default 600) |

Exact counts always come from `norse_arcjet_decisions_total`. Expected
volume: about 5–7k records an hour on multi-tenant.

**Burst mode.** Each instance counts protect calls per host over the last 60
seconds and keeps a slow moving average per host (≈30-minute memory, frozen
during a burst). When the count exceeds `ARCJET_BURST_MIN_PER_INSTANCE`
(default 40) **and** 5 × the baseline, the host is in burst mode for 5
minutes (extended while it holds). During the first 10 minutes an instance sees a host (`BURST_WARMUP_MINUTES`) it has no baseline yet, so only a host above 3x the minimum (120 calls a minute per instance, `BURST_WARMUP_MIN_FACTOR`) starts burst mode, and the baseline keeps learning: normal traffic on a fresh instance (deploy, scale-out) stays quiet, and a large flood right after a deploy is still logged in full. In burst mode every ALLOW is logged with `burst=true`,
so floods Arcjet misses come with full decision IDs rather than the 25% trace
sample. The same state sets `arcjet.burst` on the span and
`norse_arcjet_burst_active{host}`.

### Span attributes on `arcjet.protect`

Unchanged: `url.path`, `arcjet.enforced`, `arcjet.conclusion`,
`arcjet.decision_id`, `arcjet.duration_ms`, `event_loop.utilization`.
`arcjet.reason_type` is now set on every conclusion. Added (low-cardinality,
not personal): `arcjet.host`, `arcjet.tenant_id`, `arcjet.route`,
`arcjet.method`, `arcjet.denied_bots`, `arcjet.ttl`,
`arcjet.client.signature`, `arcjet.client.returning`,
`arcjet.aj_signals_present`, `arcjet.bot.kind`, `arcjet.bot.evidence`, `arcjet.burst`, `arcjet.ref_path_empty`,
`arcjet.checks`. No user agent or raw headers on spans: they are in the
record, joined by `trace_id` / `decision_id`.

```traceql
{ name="arcjet.protect" && span.arcjet.host="search.211md.org" && span.arcjet.conclusion="ALLOW" && span.arcjet.burst=true }
```

```logql
{service_name="norse-app"} | event="arcjet_decision" | host="search.211md.org" | burst="true"
sum by (client_signature) (count_over_time({service_name="norse-app"} | event="arcjet_decision" | ref_path_empty="true" [1h]))
```

## Reading Arcjet failures

A failed decision (`conclusion` `THREW`: the call threw, or `ERROR`: the
Decide API answered with an errored decision, including a timeout) is an
`arcjet_decision` record (≤20/min per instance), with the timing of **only**
the `client.protect()` call:

| Field | Meaning |
| --- | --- |
| `duration_ms` | Wall time of the protect call, measured in this process |
| `event_loop_utilization` | Share of that window (0–1) the event loop was busy, as a delta over the same window |
| `service_instance_id` | Container hostname: which replica (resource attribute) |
| `trace_id`, `flags` | Current trace, and whether it was sampled (`flags="1"`; only a sampled ID opens Tempo) |
| `error_type`, `error_message` | The error (message truncated to 256 characters) |

`ARCJET_TIMEOUT_MS` (default `500`, positive integer) is the Decide API timeout.
The page fails open in every failure case.

| Observation | Reading |
| --- | --- |
| `duration_ms ≈ 500` **and** low `event_loop_utilization` | Our timer fired on time; Arcjet (or the network path to it) did not answer within the timeout. Their side. |
| `duration_ms ≫ 500` (e.g. > 600) | Our timer fired late. The delay above 500 ms is roughly how long our event loop was blocked. Our side. |
| `duration_ms` well under 500 with `conclusion="THREW"` | Transport/DNS/TLS failure or a thrown client error, not a Decide timeout. Check egress and the Arcjet service status. |
| `conclusion="ERROR"` at ≈ 500 ms | The Decide API timeout (`ARCJET_TIMEOUT_MS`), i.e. the same case as the first row. |
| no `flags` | The failure happened in an unsampled request; only the record exists. Raise `OTEL_TRACES_SAMPLER_ARG` temporarily on dev to reproduce. |
| The same instance recurs while other replicas are healthy | Congestion on that container, not a fleet-wide Arcjet problem. Check that instance's event-loop metrics. |
| Timeouts spread evenly across all instances | Arcjet latency or the network path, not our process. |

Timeout ratio (all instances):

```promql
sum(rate(norse_arcjet_decisions_total{conclusion=~"ERROR|THREW"}[5m]))
  / sum(rate(norse_arcjet_decisions_total{conclusion!~"SKIPPED|NO_CLIENT_IP"}[5m]))
```

## Event loop vs dependency: which side is slow?

`norse_downstream_duration` includes our own event-loop delay, so a slow
histogram does not by itself mean the dependency is slow. Read it next to the
runtime metrics:

| Pattern | Reading | Next step |
| --- | --- | --- |
| **All** dependencies slow together, on **one** `instance`, with high `nodejs_eventloop_delay_p99_seconds` / `nodejs_eventloop_utilization_ratio` | Our process on that container (Payload in the same process, GC, CPU limit, a blocking job) | Look at `v8js_gc_duration_seconds_bucket`, `norse_process_active_resources`, CPU on that container; correlate with log `instance` |
| **One** dependency slow on **all** instances, event loop normal | That dependency (or the network path to it) | Check the dependency's own metrics/logs; compare `norse_api` timings with norse-api's own histograms for the same `operation` |
| Slow on **one** instance only, event loop normal | Network egress / that container's path | Check `nodejs_eventloop_*` on the instance and the dependency's view of the same requests |
| `norse_downstream_duration` p95 high but `response.parse` span and the dependency's own p95 low | Time spent before/after the call in our process | Inspect the root span's children and the event-loop metrics |

Practical order:

1. `max by (instance) (nodejs_eventloop_delay_p99_seconds{job="norse-app"})` —
   is the loop behind on one instance or all?
2. `sum by (dependency) (rate(norse_downstream_duration_seconds_sum[5m])) / sum by (dependency) (rate(norse_downstream_duration_seconds_count[5m]))`
   — mean per dependency; then split by `instance`.
3. If everything on one instance is slow *and* the loop metrics are high, it is
   our process; if only one dependency is slow everywhere, it is that
   dependency.
4. `norse_arcjet_decisions_total{conclusion="ERROR"}` plus the table above tells
   whether Arcjet timeouts are a symptom of the same congestion (high
   `eventLoopUtilization` → ours) or independent (low → theirs).

## Why OTel JS 2.x (and not 3.x)

The app is pinned to the **OTel JS 2.x / 0.222** line:

| Package | Version |
| --- | --- |
| `@opentelemetry/api` | 1.9.1 |
| `@opentelemetry/core`, `sdk-metrics` | 2.12.0 |
| `@opentelemetry/sdk-trace-base` | 2.12.x |
| `@opentelemetry/instrumentation` | 0.222.0 |
| `@opentelemetry/exporter-{metrics,logs}-otlp-proto` | 0.222.0 |
| `@opentelemetry/instrumentation-runtime-node` | 0.35.0 |
| `@opentelemetry/instrumentation-pino` | 0.68.0 |
| `@opentelemetry/instrumentation-ioredis` | 0.70.x |
| `@opentelemetry/instrumentation-pg` | 0.74.0 |
| `@vercel/otel` | 2.1.3 |

`@vercel/otel` 2.1.3 declares peer ranges of `>=2 <3` for
`resources`/`sdk-metrics`/`sdk-trace-base`, `>=1.9 <2` for `@opentelemetry/api`,
and `>=0.200 <0.300` for `api-logs`/`sdk-logs`/`instrumentation`. Next.js's
automatic instrumentation hook is what makes `register()` (and therefore
`registerOTel()`) work without a manual `NodeSDK`, and it brings the fetch
instrumentation that does real header propagation — so the SDK version is
constrained by `@vercel/otel`, not chosen freely. Upgrading to OTel 3.x means
waiting for a `@vercel/otel` release that supports it; `sdk-trace-base` is on
`scripts/deprecated-allowlist.txt` for exactly this reason.

After any install, `npm ls @opentelemetry/api @opentelemetry/sdk-metrics
@opentelemetry/core` must show **one** copy of each. A second copy of the API
silently breaks context propagation (two registries: spans created with one are
invisible to the other). Fix with `npm dedupe` or by aligning versions.

`@vercel/otel` is used instead of a hand-rolled `NodeSDK` because Next's own
fetch span only *creates* a span — it does not inject `traceparent` into the
outgoing request. `@vercel/otel`'s fetch instrumentation does, scoped by
`propagateContextUrls` to `API_URL` and `PAYLOAD_CMS_URL` so only norse-api
and the CMS internal API receive a header (not Keycloak, S3, Umami, Mapbox,
Translate, …). Because both patch the global
`fetch`, `@vercel/otel` sets `NEXT_OTEL_FETCH_DISABLED` itself so only its
instrumentation traces outgoing calls.

## Local stack (`compose.yaml`)

The local stack mirrors the production signal path — same OTLP entry point,
same `env` convention, same Grafana datasource UIDs:

```
norse-app --OTLP--> alloy :4317/:4318 --+--> tempo        (traces, metrics_generator -> prometheus)
                                        +--> prometheus   (remote write, exemplars)
                                        +--> loki         (logs, OTLP)
grafana :3001  (datasources: prometheus, loki, tempo)
```

- `alloy` — [`observability/alloy/config.alloy`](/observability/alloy/config.alloy),
  the local equivalent of production's `alloy-otlp`: `otelcol.receiver.otlp`
  (gRPC 4317, HTTP 4318) → `otelcol.processor.transform` (`privacy`, the same
  statements as production: `http.target`/`http.url`/`url.full` and span names
  cut at the first `?`, `url.query` deleted, and `query=`/`coords=`/`key=`/
  `token=`-style values redacted in log bodies and attributes) →
  `otelcol.processor.transform` (`env` from `deployment.environment.name`) →
  `otelcol.processor.batch` → Tempo (traces), Prometheus remote write with
  exemplars (metrics), Loki OTLP (logs). Local traces and logs therefore match
  production. As in production, the collector statements only cut a span URL
  from `?` onward and only redact `key=value` pairs in a log; a bare
  `#fragment` with no query string on a span is removed earlier, by the
  in-process `PrivacySpanExporter`, and one in a log field that the pino error
  serialiser does not cover is removed by no layer.
- `tempo` — [`tempo.yaml`](/tempo.yaml), monolithic Tempo 3 with the
  `service-graphs` and `span-metrics` processors remote-writing to Prometheus.
  Only its query API (3200) is published; OTLP goes through Alloy.
- `prometheus` — remote-write receiver and exemplar storage enabled, 2 d
  retention.
- `loki` — [`observability/loki/config.yaml`](/observability/loki/config.yaml),
  single binary, filesystem storage, schema v13, structured metadata allowed.
- `grafana` — datasources `prometheus`, `loki`, `tempo` (the UIDs the
  production dashboards use), with exemplar/`trace_id` → Tempo and Tempo →
  Loki/metrics links.

1. `docker compose --profile observability up` (add the profiles of your usual
   local stack, e.g. `--profile deps`).
2. Exercise a code path that calls the Norse API (e.g. load the search page).
3. Open Grafana (`http://localhost:3001`, `admin`/`admin`) → **Explore**:
   - **Tempo**: `{ resource.service.name = "norse-app" }` — a request root
     span plus a child `fetch` span carrying the propagated `traceparent`.
     Locally (`NORSE_ROLE=all`) the CMS runs in the same process, so its
     spans (Postgres included) are `norse-app` too. In the split deployment,
     query `{ resource.service.name =~ "norse-(app|cms)" }` (plus
     `resource.deployment.environment.name`) to include the CMS.
   - **Prometheus**: `norse_downstream_requests_total{env="local"}` and
     `nodejs_eventloop_delay_p99_seconds{env="local"}` after the first 60 s
     export.
   - **Loki**: `{service_name="norse-app"} | trace_id=~".+"`.
   Click the trace ID on a Loki line to jump into Tempo, and Tempo's log link
   to jump back.

`compose.yaml` sets `OTEL_EXPORTER_OTLP_ENDPOINT=http://alloy:4318` and
`DEPLOYMENT_ENVIRONMENT=local` for `norse-app`. For a non-dockerized
`npm run dev`, set the endpoint to `http://localhost:4318` (Alloy's OTLP HTTP
port is published on the host) and `DEPLOYMENT_ENVIRONMENT=local`. No
credentials are needed locally: the local Alloy accepts unauthenticated OTLP.

Seeing the **full** cross-service trace (norse-app → norse-api) locally
requires the API's own local OTLP exporter to point at this pipeline (e.g.
`http://localhost:4317` from the API's host, or `http://alloy:4317` if both
repos share a compose network). That is a `norse-api`-repo configuration
change, out of scope here.

## Out of scope

- Browser-side calls (SMS button, Payload admin components, the client error
  boundary). Only server-side work is instrumented; client-side page views go
  to Umami.
- Profiling, `node:inspector`, and any timer of ours. The only recurring work
  is the OTel SDK's own 60 s metric export and runtime instrumentation.
