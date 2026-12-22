# Analytics events from Norse

Most AnalyticsV2 events are made by Norse-API: it sees every search and
resource call, with the visitor context Norse sends as headers
([analytics-context-headers.md](analytics-context-headers.md)). Norse posts
only the events Norse-API cannot see. In M1 that is one: a search Norse
answered without calling Norse-API itself, from its own Redis cache
(ISS-2927) or by joining another visitor's identical search already on its
way to Norse-API (ISS-2955).

## searchId

Every showing of search results has a `searchId` (UUIDv7):

- Norse-API answered: its `x-search-id` response header (ISS-2915), read in
  `findResourcesOrigin` (`src/app/(app)/shared/services/search-service.ts`)
  through `fetchWrapper`'s `onResponseHeaders`. A value that is not a UUIDv7
  is ignored.
- Norse's cache answered, or the search joined another visitor's fetch: a
  new id Norse makes (UUIDv7, `v7()` from `uuid`), but only when the
  cache-hit event below is sent. The cached or shared value keeps the
  `searchId` of the search that called Norse-API, which becomes the event's
  `resultsFromSearchId`. With no event the results get no searchId at all:
  an id no event records would leave clicks pointing to an unknown search,
  and the stored one belongs to another visitor.

The search page puts it into `SearchResultsProvider`, so result clicks, page
changes and refinements carry it in the `nav-from` cookie
([nav-from.md](nav-from.md)). Every page change is a server render and a new
`findResources` call, so the context always holds the searchId of the
results on screen.

## Cache-hit `search` event

`findResources(..., { cacheHitEvent: { widgetId } })`, set only by the search
page (not landing pages or the warm-up job), calls `recordSearchCacheHit`
(`src/lib/analytics-events/search-cache-hit.ts`) on a cache hit. It reads the
visitor context while the request is live (`analyticsVisitorContext`, the
same values as the context headers) and posts one event after the response
(`after()`).

A search that joined another caller's fetch of the same key
([caching.md](caching.md#single-flight)) gets the same event. Norse-API sees
one call for all the searches that share a fetch and records one `search`
event, for the visitor whose call it was; for the others Norse posts this
one, as for a cache hit. A caller with no event (a landing page, the warm-up
job) that joins a search-page fetch gets the results without a searchId, as on
a cache hit; nothing on those pages reads it. Cache metrics (`norse_cache_*`,
`cache_hit` on `norse.search.requests`) still count a joined search as a miss.

The event:

```json
POST {API_URL}/analytics/v2/events
x-tenant-id: <tenant>
x-api-key: <tenant key>

{ "events": [ {
  "event": "search", "servedFrom": "norse_cache", "eventVersion": 1,
  "eventId": "<new searchId>", "searchId": "<new searchId>",
  "resultsFromSearchId": "<searchId stored with the results>",
  "tenantId": "…", "sessionId": "…", "surface": "website",
  "page": 1, "limit": 25,
  "parentRequestId": "…", "refinementType": "next_page",
  "websiteId": "…", "utmSource": "…", "referrerHost": "…", "botVerdict": "allow",
  "apiVersion": "v1", "engine": "classic", "queryType": "text",
  "query": "food pantry", "locale": "es",
  "results": ["sal-1", "sal-2"], "resultCount": 2,
  "modelVersion": null, "rulesVersion": null, "limitedLocale": null,
  "request": null, "needs": [], "urgency": null, "questions": [],
  "weakMatch": null, "filters": null,
  "coordinates": [-120.51, 46.60], "distance": 10,
  "userCoordinates": [-122.27, 37.8]
} ] }
```

- Fields follow Norse-API's `SearchCacheHitInputDto`
  (`docs/analytics-event-contract.md` in Norse-API). Norse-API stores the
  row with the same search fields as the search `resultsFromSearchId`
  points to, so reports need no join (ISS-3068). `ts` and `consumerId` are
  set by Norse-API.
- The search fields (built in `searchCacheHitEvent`) are what Norse sent to `GET /search`
  for these results, from the same `toSearchParams`, filled in by the rules
  Norse-API uses for its own `norse_api` row, so both rows carry the same
  search fields: `queryType` (`query_type`), `query` (trimmed, `null` when
  empty), `locale` (reduced as Norse-API reduces `accept-language`,
  `analyticsLocale`: `es-MX` → `es`), `engine` (`hybrid` for `query_type`
  `hybrid`, else `classic`), `results` (serviceAtLocationIds of the cached
  page, in order) and `resultCount` (the cached page's length, as Norse-API
  counts hits). `apiVersion` is `v1`: Norse calls only `GET /search`, so the
  v2 fields are empty (`modelVersion`, `rulesVersion`, `limitedLocale`,
  `request`, `urgency`, `weakMatch` `null`, `needs` and `questions` `[]`).
  `filters` is `null`, as on Norse-API's own rows.
- Instead of `place`, Norse sends the raw place input `coordinates`
  (`[longitude, latitude]`), `region` and `distance` (miles), only when set:
  Norse never gets the resolved place back, so Norse-API resolves it at
  ingest with the code it used for the original search and stores the place,
  never the raw values (`distance` left out is `0`, as `GET /search` reads it).
- Instead of `userPlace`, Norse sends `userCoordinates` (`[longitude,
  latitude]`): the `user-coords` cookie that `x-user-coords` is made of on a
  search (`docs/analytics-context-headers.md`), read by
  `analyticsVisitorContext` with the same format check, left out when there
  is none. Norse-API rounds it, resolves `userPlace` as for its own row and
  never stores the point (ISS-3169). Norse-API must accept the field before
  Norse sends it: the ingest refuses unknown fields with a 400.
- `parentRequestId`/`refinementType` come from the `nav-from` cookie; a
  parent id that is not a UUIDv7 is left out. `widgetId` is sent only when
  the surface is `widget`. `websiteId` (a free-text CMS field) is sent only
  when it is a UUID. Optional context fields are left out when
  unknown.
- No event (and no searchId): outside a request, for a known bot (Arcjet
  verdict `bot`; on observe-only hosts the verdict comes after the
  response, so there it is unknown and the event is sent), and for a value
  cached before searchIds were stored.
- One try, abandoned after 5 s. A failure is logged at `warn` and never
  affects the page: `Analytics events rejected by Norse-API` with the
  status (and up to 10 broken fields on a `400`), or `Analytics events not
  posted: no response` on a network error or timeout.

The endpoint is not in Norse-API's OpenAPI document (`@ApiExcludeController`),
so there is no generated SDK client for it: the post goes through
`fetchWrapper`, with `SearchCacheHitEvent` as Norse's own type of the contract.

Locally Norse-API accepts the post only with
`ANALYTICS_TRUST_CONTEXT_HEADERS=true` and `NODE_ENV=development` (no Envoy
to set the `norse-web` consumer); it logs accepted events at debug level.

Tests: `tests/analytics-search-cache-hit.test.ts`.
