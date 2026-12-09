# Search: autocomplete, `queryType`, and organization search

## Purpose

This document explains how the search dialog's autocomplete works, how the
`query`/`queryType` model flows from selection through to the `/search`
results page, and how organization search fits into that model. It is
intended for engineering agents and contributors implementing or modifying
search behavior — see also
[docs/search-intent.md](/docs/search-intent.md)
and [docs/search-deep-link-geocoding.md](/docs/search-deep-link-geocoding.md)
for narrower, adjacent flows.

## Search engine modes

`appConfig.search.searchEngine` is one of `classic` | `hybrid` |
`ai_classification`, set per tenant. It only affects how a *free-text* query
gets classified (see `deriveQueryType()` below) — it has no effect on
taxonomy or organization selections, which always bypass it.

### Pinned resources

`pinnedResourcesMode` (Search tab → Search settings, default `boost`) sets how
pinned resources rank, under every sort order. Norse-API reads it from
`search_config.pinned_resources_mode` in Redis (`buildHybridSearchConfigCache`)
for every engine, so the field shows in the CMS whatever the engine:

| Mode     | Hybrid / AI classification                         | Classic (keyword, taxonomy)          |
| -------- | -------------------------------------------------- | ------------------------------------ |
| `ignore` | pinned status not used                             | pinned status not used               |
| `boost`  | adds to the relevance score; pinned need not lead  | pinned first (no score to add to)    |
| `top`    | pinned first, then the chosen sort                 | pinned first, then the chosen sort   |

"Pinned first" keeps pinned resources at the top even under `sort=distance`,
so a pinned virtual service (no map point) does not drop to the bottom.

### Default sort

`getSortOption` (`src/app/(app)/shared/utils/getSortOption.ts`), called from
`toFindResourcesQuery`, picks the sort sent to Norse-API, and the "Sort by"
control shows that same value:

| URL                                                     | Sort                 |
| ------------------------------------------------------- | -------------------- |
| `sort` stated                                           | that sort            |
| `sort=distance` without valid `coords`                  | `relevance`          |
| no `sort`, valid `coords`, `query_type` text or taxonomy | `distance`           |
| no `sort`, anything else (no coords, hybrid, no type)   | `relevance`          |

Hybrid stays `relevance` even with a location: its query has no relevance
gate (`minimum_should_match: 0`), so nearest first would list every resource
in the radius regardless of the query, and `ResultsSection` hides the sort
control for hybrid, so it could not be undone. A URL without `query_type`
may be hybrid on the tenant's engine (`deriveQueryType`), so it stays
`relevance` too. For taxonomy, Norse-API already orders `relevance` by
distance when there are coords (`buildSort`, `relevanceMeans: 'proximity'`).
"Nearest First" is offered in the control only when the search has coords.

## Clicks before the page has loaded

The search trigger and the "Add my location" button under it
(`MainSearchLayout`) are server-rendered buttons; their `onClick` exists only
after hydration. On a slow connection the page is on screen long before its
JavaScript runs, and a click in that window used to do nothing.

`PreloadClickScript` (`shared/components/search/preload-click/`), an inline
script in the root layout's `<head>` carrying the CSP nonce, listens for
clicks on any element with `data-preload-click`. A click on one that is not
yet `data-preload-click-ready` marks it `data-preload-click-pending` and
`aria-busy="true"` (only the latest click stays pending), and Tailwind gives it
a pulsing, `cursor-progress` look. When `MainSearchLayout` mounts,
`usePreloadClick` marks each button ready and, if it is pending, clears the
mark and opens the dialog focused on the clicked field. After that the script
ignores the button and React handles clicks as usual.

To opt another button in: spread `preloadClickButtonProps` (adds the attribute
and `suppressHydrationWarning`, since the script may change attributes before
hydration), add `PRELOAD_CLICK_PENDING_CLASSES`, and call `usePreloadClick` on
its ref. Without the hook the button would stay pending for good.
`e2e/search-dialog-preload-click.spec.ts` holds back the JS chunks, clicks,
then releases them and expects the dialog.

## The four autocomplete groups

The search dialog's query input (`search-bar.tsx`) shows up to four grouped
sections, in this fixed order:

1. **Organizations** — organization name matches for the current search
   text. Only shown when the tenant's `enableOrganizationSearch` feature
   flag is on. First because a name is the most specific match, and as the
   last group it sat below the fold of the scrolling list (ISS-2935).
2. **Topics** (labeled "Categories" internally) — tenant-configured topic/
   subtopic tree (`appConfig.topics`), held in memory (no API call).
3. **Suggestions** — tenant-configured canned suggestions
   (`appConfig.suggestions`), also in memory. With an empty input the list
   shows these alone.
4. **Taxonomies** — HSDS taxonomy term matches for the current search text.

Groups 1 and 4 both come from a single API call, `GET /suggestion` (see
below), fetched through `useSearchSuggestions()`
(`src/app/(app)/shared/hooks/api/use-search-suggestions.ts`), debounced by
`SEARCH_DEBOUNCE_DELAY`. When at least two of the four groups have results,
each group is capped to its first 6 options (`MAX_OPTIONS_PER_GROUP` in
`search-bar.tsx`) so no single group crowds out the others.

### One term for every group

All four groups are built for the same term: the one the latest `/suggestion`
response belongs to (`term` from `useSearchSuggestions`, trimmed and
lower-cased; the react-query key uses it too, so case does not split the
cache). While the next term is debounced and fetched, the hook keeps the
previous results (`keepPreviousData`) and the in-memory groups stay filtered
by that previous term, so the list changes once per term instead of showing
topics first and then shifting when organizations land on top. Before
anything has loaded for a non-empty input, the list shows only its loading
row.

### Picking an option does not fetch

Picking an option writes its label into the input ("job se" → "Job
Search"). That label is not something the user typed, so `search-bar.tsx`
remembers it (`pickedLabel`) and, while the input still shows it, neither
debounces it into a new `/suggestion` request nor shows the loading spinner;
the list keeps the results of the typed term. Typing again clears
`pickedLabel`.

## The `AutocompleteOption` / `query` model

Every option in the dropdown (`AutocompleteOption`, in
`src/app/(app)/shared/components/ui/autocomplete.tsx`) carries:
- `value` — the text shown in the row and typed into the input on selection.
- `query` — the machine value that eventually becomes the `/search` request's
  `query` param. For taxonomies this is the taxonomy **code**; for
  organizations this is the organization's **name** (see "Organization
  search" below); for free text it's just the typed text.
- `queryType` — `'text'` | `'taxonomy'` | `'organization'` | `'link'`, tags
  which of the above `query` is.
- `badge` — optional secondary text shown next to the row (taxonomy code
  when `showSuggestionListTaxonomyBadge` is on; organization city/state when
  `showOrganizationLocationBadge` is on).

Selecting an option copies `query`/`queryType`/`value` into the shared
`searchAtom` (via `setSearchTerm` in `search-bar.tsx`). **Clicking** an
option only populates the search bar — the user must still click the
"Search" button. **Pressing Enter** on a highlighted option commits the
selection *and* auto-submits the form (see `Autocomplete`'s keyboard
handling) — this asymmetry is intentional, not a bug.

## `QueryType` and `deriveQueryType()`

`src/app/(app)/shared/lib/search-utils.ts` defines the authoritative
`QueryType` enum (`text` | `hybrid` | `taxonomy` | `organization` |
`more_like_this`) and `deriveQueryType()`, which decides what `query_type`
actually gets sent to `/search`:

1. If the origin `queryType` is `'organization'` or `'taxonomy'`, that wins
   outright — free-text classification never overrides an explicit
   selection.
2. Otherwise, if the query string itself looks like a taxonomy code, treat
   it as `taxonomy` anyway (handles typed-in codes).
3. Otherwise, fall back to `hybrid` or `text` based on the tenant's
   `searchEngine`.

`buildSearchUrl()` (`src/app/(app)/features/search/utils/buildSearchUrl.ts`)
calls `deriveQueryType()` and writes `query`, `query_label`, and `query_type`
onto the `/search` URL. The results page reads them back verbatim via
the lift (`liftSearchParams`, see [docs/search-intent.md](/docs/search-intent.md)) — nothing downstream needs to know how a `queryType`
was derived, only what it is.

Search submissions use the resolved `query_type` for their Umami custom event:
`taxonomy` emits `search_taxonomy`, `hybrid` emits `search_hybrid`, and other
searches emit `search_text`. This includes free-text searches on `hybrid` and
`ai_classification` tenants, even though the search input's own `queryType` is
`text` (or unset for AI-classification navigation).

Widget landings emit the Umami `widget_search` event with `widgetId`, `query`,
and `queryLabel`. Location is sent as separate properties: `searchCoordinates`
(comma-separated longitude/latitude), `searchCity`, `searchZipCode`,
`searchCounty`, `searchRegionId`, `searchRegionType`, and `searchMode`. User
location is separate as `userCoordinates`, `userCity`, `userZipCode`, and
`userCounty`. The selected location label (`searchLocation`) is not sent;
geocoded fields are scoped to the selected area and are empty when unavailable.
The Widget Searches metric counts this event; an Event Card can break it down
by these properties. Widget landings do not emit separate `search_text`,
`search_taxonomy`, or `search_hybrid` events.

Widget embeds can set a distinct `wid` to identify the instance. Searches from
embeds without an ID are recorded with an empty `widgetId` and cannot be
attributed to a specific instance. Older links carrying `widgetId` are
recognized; the value survives geocoding and AI-classification redirects. A
new search submitted in Norse does not inherit it. Old widget links without a
`widgetId` cannot be identified as widget searches.

The event represents a results-page landing, not a deduplicated button click:
reloading or reopening a widget URL can emit it again.

## The AI-classification precedent

For `ai_classification` tenants, a free-text query triggers a second API
call (`predictSearchNeeds`) *before* navigation, which can either resolve
directly to a `hybrid` search or open a clarification UI
(`AiClassificationOptions`) that ultimately calls `reRankSearchNeeds` and
then navigates. The prediction gets 8 seconds (`PREDICT_TIMEOUT_MS`); past
that, or if it fails, it is `null` and the search goes ahead as typed rather
than leaving the dialog's Search button spinning. This is the precedent for "a second API call feeding a
`queryType` before the user reaches results" — organization search doesn't
need this (it resolves synchronously from the already-fetched suggestion
list), but it's useful context if a future queryType needs the same shape.

## Organization search

### Data flow

`GET /suggestion?query=<text>` (via the generated `Suggestion` SDK client,
`suggestionApiClient`) returns **both** taxonomies and organizations in one
response, unconditionally — there is no way to request one without the
other:
```json
{
  "taxonomies": [{ "id": "string", "code": "string", "name": "string" }],
  "organizations": [{ "organization_id": "string", "name": "string", "city": "string | null", "state": "string | null" }]
}
```
`getSearchSuggestions()`
(`src/app/(app)/shared/services/search-suggestions-service.ts`) wraps this
call with the standard per-request `x-tenant-id`/`accept-language`/
`x-api-key` headers (see the "Norse API tenant requirement" in
[AGENTS.md](/AGENTS.md)) and caches each response for a minute in memory and
an hour in Redis. `useSearchSuggestions()` exposes it as a
react-query hook. The `enableOrganizationSearch` flag does **not** change
what's requested — the API always returns both — it only controls whether
`search-bar.tsx` turns the `organizations` array into visible dropdown
options.

### Identity: stable `organization_id`, not name

Selecting an organization sets `organization_id` to the organization's stable id
and clears the free-text query (`query = ''`). `GET /search?query_type=<tenant engine>&organization_id=<id>`
uses the id to scope results to that organization. This replaced the earlier
name-based organization filter (`query_type=organization&query=<name>`) once the
backend gained support for filtering by stable organization id.

### Feature flags

- `enableOrganizationSearch` (default off, per tenant) — gates whether the
  Organizations group ever renders and whether `organization_id` is ever used
  in that tenant's UI.
- `showOrganizationLocationBadge` (default off, per tenant) —
  gates the city/state badge on organization rows. Mirrors
  `showSuggestionListTaxonomyBadge`'s role for taxonomy codes.

### Standalone `GET /organization`

A separate, tenant-scoped organization typeahead endpoint
(`organizationApiClient.organizationControllerSearch`) also exists and is
wired into `src/lib/api/clients.ts`, but is **not** consumed by the search
dialog (which uses the combined `/suggestion` call above). It's reserved for
a possible future standalone organization-search UI.
