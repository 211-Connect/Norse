# Analytics events from Norse

Most AnalyticsV2 events are made by Norse-API: it sees every search and
resource call, with the visitor context Norse sends as headers
([analytics-context-headers.md](analytics-context-headers.md)). Norse posts
only the events Norse-API cannot see: a search Norse answered without
calling Norse-API itself, from its own Redis cache (ISS-2927) or by joining
another visitor's identical search already on its way to Norse-API
(ISS-2955), and, from M2, the browser events (below).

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

v2 (ISS-3146): the searchId comes with the answer of every recorded v2 search,
from the server render (`fetchV2Server`) and from Norse's `/api/v2-search` route, which
relays Norse-API's `x-search-id` to the browser. `withSearchId` keeps it on
the answer as `searchId`. Each page loaded with "load more" is its own
search with its own searchId; the results bridge
(`v2-results-bridge.tsx`) gives `SearchResultsProvider` the searchId of the
first page and a `resultNav` map with the search and rank of every listed
result, which result clicks use.

Only a recorded search has a searchId: an answer fetched for nobody (a
lookup, some server renders) has none. When the visitor then sees it, it is
fetched again as the visitor's search, which records the event and gives the
searchId. A search with "need tabs" ranks a click in the tab's list, while
the event's `results` hold the main hits.

Not recorded, on purpose (ISS-3165): results shown again from the react-query
cache within a minute (back to a recent answer, a page loaded earlier) call
nothing and send no event; clicks on them name the search that gave them.

The search guide (`/find`) records its searches too: each answered question
there is a search of its own, with the one before it as its parent. Going on to
the results with nothing changed reuses the answer and records nothing more, however long the visitor stayed.

Known limit: when Norse gives up on a slow call (a timeout) and asks again,
Norse-API may have recorded the first one too.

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
  "weakMatch": null, "filters": [],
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
  `filters` holds the result-panel filters as `key:value`, by the rules of
  Norse-API's `facetFilters` (one entry per value, trimmed, sorted, no
  repeats), and is `[]` when the search had none. Norse caches no search with
  filters, but one that joined an identical search in flight has them.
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

## Browser events

What only the page sees (M2, ISS-3172): listing views and clicks, page
clicks, AI Classification steps. The contract is Norse-API's (ISS-3171,
`docs/analytics-event-contract.md` in Norse-API, "Browser events"); Norse's
types are in `src/lib/analytics-events/browser-events.ts`.

Umami is not touched: `trackEvent` and its calls stay as they are. A page
calls `trackBrowserEvent` (`src/app/(app)/shared/lib/browser-events.ts`)
next to it, so Umami can later be unhooked by deleting the `trackEvent`
calls. `search_step` comes with ISS-3176.

| Event | Where |
|---|---|
| `resource_viewed` | resource page (`use-resource-view-tracking.ts`), once per page |
| `phone_click`, `website_click`, `direction_click`, `email_click` | resource page (`resource-components/`), result cards (`search-card-components/`), `GetDirectionsButton` |
| `website_button_click`, `resource_details_click` | result cards: the Website button, the details link and the title |
| `favorite_add_to_list` | `AddToFavoritesButton`, after a list accepted it |
| `safe_exit_click` | `SafeExitLink`, sent at once (`trackBrowserEventNow`, `sendBeacon`): the page is left |
| `sms_click` | `SmsButton`, on the click that opens the SMS app or dialog, as for Umami |
| `callout_click`, `alert_click`, `highlight_click` | home page: linked callouts (`calloutType`), alert and highlight buttons (`title`, cut to 200 characters) |
| `language_switch` | `LanguageSwitcher` |
| `visit_link` | `PageView`, once per session (`visitLinkFor`, `src/app/(app)/shared/lib/visit-link.ts`) |

The card call button sends `phone_click` in v2 only: it has no Umami event.
Email, the Website button and the details link were Matomo only.

**Listing clicks** (`useListingAnalytics`,
`src/app/(app)/shared/context/listing-analytics-context.tsx`) take their
`placement` and search from the nearest `ListingAnalyticsProvider`: each
result card (`CardLayoutRenderer`: `search_card`, the `searchId` of the search
that gave the card and its position there) and the resource page
(`ResourcePageContent`: `resource_page`, the search of the result click that
opened it). A shared control (directions, favourites) needs no props. Outside
a provider nothing is recorded, and a card outside search results (the
favourites pages) gets none: the contract has no placement for it.

**`rank`** is the listing's 1-based position on the results page that
`searchId` names, as in `nav-from`: page 2 starts at 1 again. Every results
page is its own `search` event with `page` and `limit`, so the position in
the whole result is `(page − 1) × limit + rank` in a query. `rank` is sent
only with its `searchId`. On v2 each loaded page is its own search, so a card
of a later page carries that page's `searchId` and its position there
(`resultNavOf`, the same pair as in `nav-from`). `rank` counts hits, not
cards, so it points into that search's `results`: v2 folds a service's
locations into one card, and the second card can have rank 7. Two lists have
no such place in `results`: a need tab with its own hits (rank in the tab) and
a page loaded for a map pin (rank goes on after the search above it). The
extra crisis cards (`crisis_more`) are no hits of the search: their clicks
carry no `searchId`.

**`visit_link`** (ISS-3178) links the sessions of one browser. The page
keeps a `visitorId` (UUIDv7) in `localStorage` (`analytics-visitor-id`) and,
on the first page of each session, sends it with `isNewVisitor` (true when
it was made just now). `analytics-visit-linked-session` holds the session it
was sent for, so it goes about once per session across tabs (two tabs
opened at the same moment may both send it). Only while
`ANALYTICS_V2_BROWSER_EVENTS` is on (`appConfig.analyticsV2BrowserEvents`):
otherwise no id is kept. Without a session id
or a usable `localStorage` (blocked by privacy settings) nothing is sent: a
new id every time would count one browser many times. Norse-API stores only
an HMAC of the id (its `docs/analytics-event-contract.md`, "Browser
events"); the route forwards it without `userCoordinates`. Counts browsers,
not people; Safari clears `localStorage` after 7 days without a visit.

**`resource_viewed.entry`** (`resourceViewEntry`,
`src/app/(app)/features/resource/lib/resource-view-entry.ts`): the result
card's `search_card` / `topic_card` from `nav-from`; `shared` when the share
redirect (`/share/<code>`) marked the address with `entry=shared`
(`withSharedEntry`; the page removes it from the address); `external` when
this page was loaded from another site (`document.referrer`, only on the
document's first resource view, at the page it was loaded at: after an
in-app navigation the referrer still names the first load's); else `direct`. Umami keeps `deep_link` for the last three.

```
trackBrowserEvent → page queue → POST /api/analytics/interactions → after() → POST {API_URL}/analytics/v2/events
```

**In the page.** `trackBrowserEvent` stamps each event with `eventId`
(UUIDv7), `eventVersion: 1`, `clientTs` (the browser's clock, only for the
order of browser events within a session) and `locale` (`<html lang>`
through `analyticsLocale()`: `zh-Hant` → `zh-hant`). The queue sends a batch
5 s after the first waiting event, or at once at 20 events, and with
`sendBeacon` (a keepalive `fetch` when refused) on `pagehide` or when the
page is hidden. The queue (`BrowserEventQueue`) is made on the first event,
with its listeners; nothing has to switch it on. While
`ANALYTICS_V2_BROWSER_EVENTS` is off the route answers with
`x-analytics-off: 1` and the queue stops for the rest of the page's life, so
a page sends at most one batch. It never throws.

**The route** (`src/app/(app)/api/analytics/interactions/route.ts`):

- Same-origin (`403` otherwise) JSON (`415` otherwise) only. `204` and
  nothing forwarded while `ANALYTICS_V2_BROWSER_EVENTS` is not `true` (with
  `x-analytics-off: 1`), or
  without a `session-id` cookie as the proxy mints it (32 hex characters):
  Norse-API stores browser events only with a session.
- The shared guard: the host's tenant and its login wall. No request limit
  for now, and no Arcjet, which is billed per call
  ([public-endpoint-protection.md](public-endpoint-protection.md)).
- Body at most 64 KB (`413`, read with a byte counter: Next.js has no body
  limit for route handlers, and the proxy does not run on `/api`). Its
  outline is checked with zod: 1 to 50 objects with a known browser `event`
  (`400` otherwise). The fields of each
  event are not checked here: Norse-API checks them, leaves out an event
  that breaks its contract and keeps the rest of the batch, so one bad
  event never costs the others. `postAnalyticsEvents` logs what it left
  out at `warn` (`Analytics events left out by Norse-API`, fields only).
- Sets `tenantId` (the host's), `sessionId` (cookie), `websiteId` (the
  tenant's main Umami website from the tenant document, when a UUID; left
  out otherwise), `surface: "website"` and
  `userCoordinates` (the `user-coords` cookie; Norse-API turns it into
  `userPlace`), dropping any value the page sent for these, `ts`,
  `consumerId` and `userPlace`.
- Answers `204` and posts after the response with `postAnalyticsEvents`
  (`src/lib/analytics-events/post-events.ts`), as for a cache hit.

Every browser event is `surface: "website"`. The widget is a search box on
the tenant's own site and runs no Norse code; it opens Norse's results page
with `widgetId`, and only searches with it in the URL are `surface: "widget"`
([analytics-context-headers.md](analytics-context-headers.md)). Clicks after
them are found through their `searchId`.

**No retries**, in the page or the route: Norse-API sets `ts` when a batch
arrives and finds a repeat by `(eventId, ts)`, so a batch sent again would be
stored twice. A failed send is a lost event, logged by
`postAnalyticsEvents` like a cache hit. If retries are ever needed, Norse-API
needs a dedup on `eventId` first.

Off switch: `ANALYTICS_V2_BROWSER_EVENTS=true` turns it on. On in dev; turned
on in staging and production at the M2 rollout (ISS-3180).

Tests: `tests/analytics-browser-events.test.ts`.
