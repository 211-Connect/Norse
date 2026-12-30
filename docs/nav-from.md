# The `nav-from` cookie

A short-lived cookie that tells the next request which search, and which position in it, a navigation came
from (ISS-2918). The search page and resource pages pass it on to Norse-API as headers, so the search event
of a refinement or next page names its parent search, and the `resource_fetch` of a resource opened from the
results names the search, the rank and the entry point (search card or topic card, ISS-3069). Umami tracking
does not change.

Design: the search event model ("The nav-from cookie", "Headers from Norse to Norse-API").

## Value

| Click                                    | Value                              | Consumed by    | Norse-API headers                                               |
| ---------------------------------------- | ---------------------------------- | -------------- | --------------------------------------------------------------- |
| Result card → resource page              | `<searchId>.result.<rank>.<entry>` | `/search/<id>` | `x-search-id: <searchId>`, `x-rank: <rank>`, `x-entry: <entry>` |
| Results page change                      | `<searchId>.next_page`             | `/search`      | `x-parent-request-id`, `x-refinement-type: next_page`           |
| Filter, age, sort or distance change     | `<searchId>.refine`                | `/search`      | `x-parent-request-id`, `x-refinement-type: refine`              |
| Distance change to a wider reach (below) | `<searchId>.widened_distance`      | `/search`      | `… x-refinement-type: widened_distance`                         |
| v2: answered clarifying question         | `<searchId>.answered_questions`    | `/search`      | `… x-refinement-type: answered_questions`                       |

- `searchId`: the search on screen. Any RFC 9562 UUID, checked with zod `z.uuid()` (Norse-API's request ids are UUIDv7), lower-cased.
- `rank`: the card's 1-based position in the results on screen (a positive integer, digits only, at most Postgres `int4`). Every results page
  is its own search with its own searchId, so the rank counts from 1 on each page. On v2 it counts hits, not cards: a card can fold several
  locations, each with its own place in the search's `results`.
- `entry` (ISS-3069): `topic_card` when the search on screen was started from a topic card on the home page
  (`searchEntryAtom`), `search_card` for any other search (typed, AI, a shared `/search` link). A value without
  an entry (`<searchId>.result.<rank>`, the format before ISS-3069, set by a page loaded before the deploy) is
  read as `search_card`.
- Any page change counts as `next_page` (also "previous" or a page number); clicking the current page sets
  nothing.
- `widened_distance` means the same place searched further out (`refinementTypeOf`,
  `src/app/(app)/features/search/utils/refinementType.ts`). A point search (an address): a larger radius, or
  "any distance" (`0`). An area search (`region`, docs/area-search.md): a radius that adds more miles past the
  area's outline, from "Area only" (no `distance`) or from a smaller radius, read like the request
  (`areaDistance`, whole miles capped at 100). An area has no "any distance": `0` is "Area only".
- Everything else is `refine`: a smaller radius, back to "Area only" (the area alone is always inside the area
  plus a radius), and any change of area or between an area and a point, which searches a different place.

Attributes: `Path=<target path>; Max-Age=10; SameSite=Lax`, plus `Secure` on https. Not HttpOnly: the page
sets it on click.

**Path scoping (differs from the design's `Path=/`).** The cookie's `Path` is the target page's path without a
trailing slash, custom base path and locale prefix included (`/es/search/<id>`, `/search`). Only requests for
that page carry it, so a navigation elsewhere, in this tab or another, can't pick it up. The browser still sends
it for the same path with a trailing slash. A refinement cookie scoped to `/search` is also sent to
`/search/<id>`, so the proxy takes only the value meant for the page (results for a resource page, refinements
for the search page).

## Validation

The cookie is user-controlled. `parseNavFrom` (`src/app/(app)/shared/lib/nav-from/nav-from.ts`) accepts only the
shapes above: a UUID, `result` with a rank in range and an optional `search_card` or `topic_card`, or a
refinement type from the allow-list, at most 80 characters. Anything else is ignored. This happens where the cookie is read back, in the proxy. Writing it (`encodeNavFrom`) is not validated, the value is ours. The
page reads the proxy's `x-norse-nav-from` with `decodeForwardedNavFrom`, without validating again: the proxy sets
it only from a value it accepted and always drops one sent by the client. The header builders
(`resourceNavHeaders`, `searchNavHeaders`) do validate, since `getResource` and `findResources` are server
actions a client can call with any arguments.

## Flow

1. **Click** (browser, `src/app/(app)/shared/lib/nav-from/nav-from-client.ts`):
   - result cards: `ResourceNameComponent` and the "View details" link (`useResultNavFromClick`, with the card's
     `useResourceCardEntry`);
   - pagination: `ResultsPagination` → `CustomPagination`'s `onNavigate`;
   - filters, age, distance: `useSearchResultsNavigation().updateSearch`, typed by `refinementTypeOf`;
   - sort: `SortSelect`.

   All of them take the searchId from `SearchResultsData.searchId` (`useSearchResults`). The cookie is set only
   when the target is the page that consumes that kind (a landing page target, for example, gets none).

2. **Proxy** (`src/middlewares/navFromMiddleware.ts`, called from `src/proxy.ts`): `takeNavFrom` runs before
   `i18nRouter`. It always removes a client-sent `x-norse-nav-from` request header, and for a GET of the search
   page or a resource page that is not a prefetch it sets that header to the validated value for the page.
   `finishNavFrom` runs after the cache policy and, unless the response is a redirect, deletes the cookie
   (`Max-Age=0`, same `Path`) and sets `Cache-Control: private, no-store`.
3. **Page** (`nav-from-server.ts`): `readRefinementNavFrom` (search page → `findResources({ navFrom })`) and
   `readResultNavFrom` (resource page and its `generateMetadata` → `getResource(…, searchId, rank, entry)`, entry
   from `readResourcePageEntry`: the click's, or `deep_link` without one; none for a router prefetch, so a
   prefetched link is not counted as a deep link). Every resource page view sends `x-entry`;
   other resource calls (printing, the batch fallback) send none and get a null entry. The search headers are not
   part of the search cache key; a Norse cache hit calls nothing.
4. **Browser** (not yet): no client component reads the value. Browser events that need the search and rank
   of a resource page view (M2) will add that together with their first consumer.

## v2 searches (ISS-3146)

On a v2 page the browser runs the search after a client navigation: the server render skips it
(`seedOnServer`). The cookie still goes the same way:

1. `useV2Navigate` (an answered question: `answered_questions`; any other change: `refine`) and the v1
   controls on the page (distance, filters, sort) set the cookie with the searchId of the results on
   screen, from `SearchResultsProvider`.
2. The proxy takes it for the RSC request of `/search`; the page reads it (`readRefinementNavFrom`) and,
   when it did not run the search itself, passes it to the browser (`V2SeedProvider nav`).
3. The results query (`useV2Search`) sends it to `/api/v2-search` as `x-parent-request-id` and
   `x-refinement-type`; the route validates it (`searchNavHeaders`) and forwards it.

A new distance is searched before the URL and the server render follow, so `updateSearch` also keeps
the parent in the browser for the coming call (`useMarkNextV2Call`), and that one wins over the
server's. `answered_questions` is only for a question about the need (the emergency one included): the
guide's place step and leaving the crisis screen are `refine` (`answerRefinementType`).

The search guide (`/find`) has no `SearchResultsProvider` and no cookie. There the parent stays in the
browser: a change (`useMarkNextSearch`) keeps the searchId on screen for the next search
(`v2-showing.ts`), and `useV2Search` takes it before the one the page gave. A new text starts over, without a parent, as on v1. "Back" and "Clear answers" are `refine`.

"Load more" needs no cookie: each loaded page names the page above it as its parent, with `next_page`
(`useLoadMorePages`). A page loaded to show a map pin's result is not a search: clicks on it name the
search above it, with ranks going on from there (`resultNavMap`). A full page load runs the search on the server, which sends the headers itself.

## Soft navigations

Client-side `Link` clicks and `router.push` send RSC requests to the same path (`?_rsc=…`). The proxy runs for
them, the browser applies the `Set-Cookie` of a fetch response, and the dynamic pages render again on the server,
so the props reach the page as on a full load. The router cache keeps dynamic pages for 0 s (Next 16 default),
except on back/forward, which set no cookie.

## Prefetches

A prefetch must not consume the cookie. The proxy skips requests the browser marks as speculative
(`Sec-Purpose`, `Purpose`, `X-Purpose`, `X-Moz`: prefetch/prerender/preview) and `next-action` POSTs. Next
strips the App Router's own `Next-Router-Prefetch` and `RSC` headers before the proxy runs
(`FLIGHT_HEADERS`, `next/dist/server/web/adapter.js`), so a router prefetch looks like a navigation there.
What keeps it from taking the cookie:

- the links and pushes that set it never prefetch (`prefetch={false}`, `router.push`);
- the cookie is scoped to the exact target path and lives 10 s, so only a prefetch of that same page within
  that window could carry it;
- Next restores the flight headers for the render, so the page ignores the value on a router prefetch
  (`readNavFromRequest`) and never forwards it to Norse-API.

The remaining case, another link to the same page prefetching in those 10 s, loses the value (the navigation
then has none); it never attaches it to the wrong navigation.

## Browser cache

Resource pages are `private, max-age=1800` in production (`src/proxy.ts`). A response that consumed the
cookie is `no-store` instead, so resource pages opened from results are not kept in the browser cache: every
open from results, a reopen of the same resource included, reaches Norse and Norse-API with its search and
rank (and records its own `resource_fetch`). The page itself no longer holds the search or rank, so this is
about counting each open, not about a cached page showing an old value. A page cached from another visit
(deep link, favorites) that is opened from results within 30 minutes is served from cache: the proxy never sees
the cookie, nothing is forwarded, and the cookie expires on its own after 10 seconds.

## Where the searchId comes from

The search page puts Norse-API's `x-search-id` (ISS-2915), or Norse's own on a cache hit, into its
`SearchResultsProvider` value (ISS-2927, [analytics-events.md](analytics-events.md#searchid)). While it is
unknown (Norse-API sent none, or the search failed) no click sets the cookie.

Not covered: map popups and pins (no rank; a resource opened from them is recorded as `deep_link`), the search dialog (a new search, not a refinement),
the legacy v1 AI-classification questions (no searchId), refinements on a landing
page (their target is the landing page, not `/search`), session and context headers (ISS-2922).

Tests: `tests/nav-from.test.ts`.
