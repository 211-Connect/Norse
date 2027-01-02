# Map pins: every search result on the map

## Purpose

Showing only the current page of results on the search map meant a search
with 489 matches drew about 25 pins, and an agency on a later page looked
unlisted (ISS-1747, P026). The map shows every result, up to
10,000, as small circles: the current list page in the tenant's primary colour,
and the rest in a solid tint of it, halfway to white.

## Where it is configured

Nowhere: every tenant gets it. Each search costs a second Elasticsearch
query (`GET /search/pins`).

It used to be opt-in per tenant through **Resource Directories > Search >
Search Settings > Show all results on the map** (`showAllResultsOnMap`). The
setting is gone; its columns are dropped after the release by
`migrations/postgres/destructive/20261217_074357_remove_show_all_results_on_map_destructive.ts`
(see that folder's README).

## Architecture

```
/search page (server)
  ├ GET /search         the list
  └ toPinsQuery         the pins request, without page, limit or sort
        ↓
SearchResultsProvider { results, pinsQuery, totalResults, isTotalCapped }
        ↓
MapContainer
  ├ useSearchPins → GET /api/search-pins (Norse) → GET /search/pins (Norse-API)
  ├ pins + results, grouped by address → points   canvas circles
  └ the list's points → markers   invisible DOM targets for the keyboard
```

- **API.** `GET /search/pins` in Norse-API takes the same params as `GET /search`
  and reuses its request builders, so both match the same resources. It drops
  facets, returns only the fields a pin needs and keeps only located resources.
  Hybrid search skips the embedding and taxonomy lookup unless `relevance_cutoff`
  is on: filters alone decide what matches, so ranking only matters past the
  limit, where pins are ordered lexically and can differ from the list.
- **Client fetch.** The page renders the list without waiting for pins and
  passes the map a query string (`toPinsQuery`). The map fetches it from
  `/api/search-pins` with React Query, showing "Loading all locations…" as the
  legend's last row. The page's own results are circles from the
  first render, so nothing changes shape when the rest arrive. The route takes the tenant from the host, never the
  query, keeps only the params a search matches on (`parsePinsQuery`), and has
  Arcjet bot protection like the search page (`isRouteDenied`, see
  [bot-protection.md](bot-protection.md)).
- **Cache.** Three levels, all keyed without `page`, `limit` and `sort`, so every
  page of a search shares them: React Query in memory (fresh for an hour, kept
  5 minutes after the last search that used it), the browser
  (`Cache-Control: private, max-age=3600`) and Redis under
  `search_pins:<tenant>:<locale>:<hash>`, an empty result included (a failure
  is never cached). Redis is read for every request but written only for
  the empty search (the whole directory, 6 hours: the same for every
  visitor, and 4–10 s to build uncached); other searches' pins, landing
  pages' included, were almost never read again
  ([caching.md](caching.md#which-searches-are-written-to-redis)).
  A v2 search uses the same cache (`cachePins`), only for a request that
  names nothing (`isWholeDirectoryCall`). Its key is the Norse-API URL, so a
  tenant setting that Norse sends in it (the grouping) makes a new entry. An answer that Norse-API marks
  `no-store` is not saved.
  Values over 8 KB are gzipped. The browser and React Query keep pins up to
  an hour, so after a data import the map can lag the list by that long. An import can also give a
  resource a new `_id`, so the list's own results are dropped from the pins by
  `_id` or resource id (`omitPagePins`); otherwise each would count twice at
  its address. A click on a v2 pin finds its card the same way (`showsPin`). Turning the list's page sends no pins
  request at all, and neither does a search whose results all fit on its first
  page: the map then draws its circles from the page alone. `coords` are rounded to two decimals (about 1 km) so neighbours share
  one too. They cannot be dropped: they filter by service area even at
  `distance=0`.
- **No short timeout.** Pins never hold up the page, so there is no wait to
  cut short. The v2 route gives Norse-API 20 s, only to end a hung call: the
  whole directory can take more than the 6 s a list search gets. Until they arrive, and if they fail (after one retry), the map shows
  the current page's results as circles, with the legend. A new search drops the
  previous search's pins straight away rather than colouring them for the new
  list.
- **AI classification.** It needs no special handling: results load through
  `GET /search`, so pins use the same request. Pins are skipped only when the
  clarify dialog opens over the page and hides the map.
- **Area search.** Pins take the same `region`, `distance`, `radius_match`
  and `unlocated` as the list, so they show the same resources; the map
  draws the area's outline, and any radius past it, under them (see
  docs/area-search.md).

## Two maps: v1 and v2

Tenants on the v1 search and tenants on v2 (`featureFlags.enableV2Api`) have
separate map components, so that a change to one can't alter the other:

| | v1 | v2 |
| --- | --- | --- |
| Map | `map/maplibre-v1/` | `map/maplibre/` |
| Search page container | `map-container-v1.tsx` | `map-container.tsx` |
| Legend | `map-legend-v1.tsx` | `map-legend.tsx` |
| Popup | `map-popup.tsx` | none |

`map-renderer.tsx` picks the map by the flag, also for the resource and
favorites pages. `search-page-shell.tsx` (v1) and `search-page-shell-v2.tsx`
render their own container. The pins request, its cache and the 10,000 cap are
shared. The rest of this page describes v1, unless it says v2.

## Map behavior

- **Circles** are MapLibre `circle` layers (`maplibre/points-layer.ts`),
  drawn by the GPU at their own size, so their edges stay smooth at every zoom,
  with an 8px click tolerance. From zoom 10 a shared address's circle turns
  transparent and an icon takes its place: the circle with its count drawn in,
  centred on the digits, drawn on a canvas at the size it shows (9px or 11px
  radius, at the screen's pixel density) the first time the map asks for it
  (`styleimagemissing`). Text in its own layer would draw above every circle;
  the icons sit above their own colour's circles (larger counts stack higher
  anyway) and below the next colour's, so a list circle covers a light count.
  An icon scaled far from its drawn size blurs and loses its round edge, which
  is why single circles aren't icons. Three sources: every location, light, uploaded once per
  search; the list's current page, dark, drawn above it; and the hovered circle
  and the one whose popup is open, drawn larger above both. Turning the page
  re-uploads only the page's locations; the rest stay while they're the same
  places, checked by an order-independent signature (`toPlacesSignature`)
  rather than by sorting. A circle is known by its place (`toPlaceKey`), as a
  shared address's first result changes with the page.
- **Popups are built when they open** (`MarkerDef.getPopup`), not for every one
  of 10,000 circles on each page change.
- **Circles are the same size** whether or not they're in the list. Only the
  colour differs, and the list's are drawn on top. They grow with the zoom, from
  3px radius at zoom 5 to 10px at 14, so a zoomed-out state shows where results
  are dense rather than one blot. They grow 2px on hover and 3px while their popup
  is open (`setSelectedPlace`), drawn again above all others.
- **Circle colours.** The list's: the primary with a white ring. The rest: the
  primary halfway to white with a primary ring, which keeps them visible on a
  light basemap, and 55% opaque at zoom 5, solid from 9, so overlapping circles
  read darker where results are dense. Rings are a share of the radius, so they
  grow with the circle.
- **Several resources at one address** share a circle, whose popup lists them
  without scrolling, moving the map to fit, unless the list is taller than the map.
  Below zoom 10 the circle has a second one just behind it, so it reads as a
  stack. From zoom 10 (city level; on v2 from 8, the fit of a county-wide search) it shows its count instead, and is at least
  9px in radius (11px for `99+`, above 99) so the digits fit. On a light circle
  the count is the primary in bold, the same colour as the circle's ring,
  darkened only as far as it takes to read 3:1 against the circle
  (`toCountOnSubtleColor`; white there is only about 2:1); on a list circle the
  primary's foreground colour, semibold. The legend's sample count uses the
  same colour. Larger counts stack
  higher within each colour, so a shared address sits above single resources.
  An address counts as in the list if any of its resources is, and its popup
  marks those resources with the same dark dot and a faint tint, listing them
  first.
- **Clicking a circle in the list** scrolls the list to that result, just below
  the header when the tenant's header is sticky, and opens its popup. Clicking
  any other circle opens its popup only. On v2 there are no popups: a list circle scrolls the list, and any other
  circle loads the list through that result's page (`usePinPageRequest`).
  While the first page is incomplete (`partial_results`, see
  [search.md](/docs/search.md#incomplete-v2-lists)) no further page loads.
- **A legend** in the map's corner explains the two circles ("On this page" and
  "On another page", so a light circle reads as a result still in the search,
  just not on the list's current page), the count on a shared
  address and the two location points, each row only when the map shows it.
  With HTML dots (no pins request, e.g. under the clarify dialog) it shows
  only the location rows. Below
  `lg`, where the map is 320px high, it stays folded behind a "Map legend"
  button, which shows a spinner while the rest of the circles load.
- **Zoom buttons** (+ / −) sit in the top-right corner of every MapLibre map
  (search, resource, favorites), for readers without a scroll wheel or pinch.
  Using them counts as using the map, so the rest of the circles arriving later
  doesn't refit the view.
- **A tapped pin on an upright tablet (v2)** moves to the middle of the map left
  above its card, which sits along the bottom. A phone, where the card hangs at
  the pin, moves the map only when the card or the edge hides the pin.
- **The open card's pin** stays dark blue on v2 while its card is open. A card
  over the map moves the map only when it covers that pin or the pin is out of
  view.
- **Margins around a v2 frame** come from the controls on the map. Each control
  pads only the edge where it takes the least share of the map
  (`control-padding.ts`), so a corner control does not reserve a whole side.
- **First load and new searches** fit the central 95% of locations
  (`getCoreExtent`), so a few distant results don't zoom out to the continent.
- **Turning the list's page** recolours the circles and leaves the map where it
  is.
- **Every result on the list's page is on the map**, dark, even if the pins
  leave it out: the page's results come from `GET /search` and go in first, and
  pins with the same id are dropped. Results without coordinates have no circle.
- **Pins that are loading or fail** leave the page's circles on their own.
  Where no pins request is made (`pinsQuery` null) the page's results are HTML
  dots (see "Maps without circles").
- **A map that crashes** never replaces the page. It retries with the current
  page's pins only, then shows a message beside the list, and tries again on the
  next results. Each crash is still reported through the error webhook.
- **Location points.** A point search (`coords` in the URL) shows the
  searched point in yellow (`map-search-location`, legend "Search location"):
  it's part of the first fit. The visitor's device shows in green
  (`map-user-location`, legend "Your location") only once they have allowed
  geolocation: the map checks `navigator.permissions` and reads the position
  quietly, never asking, and keeps it in memory, never in a cookie
  (`useGrantedDeviceLocation`). It is never part of a fit, as the device can
  be far from the searched place, and arrives on its own time without moving
  the map. Within about 100 m of the searched point (after "Use my location")
  only the green one shows. Both are white-ringed dots with a halo. An area
  search shows neither (docs/area-search.md).
- **Radius outline.** A point search with a radius (`distance` 1+, not "Any")
  outlines the circle it covers around the searched point, in yellow like the
  point and subtle like a Region's reach: a dashed, see-through 2px outline
  over a faint fill, drawn under the results, as an area
  search outlines its Region. The circle is computed in the browser
  (`toCirclePolygon`, 64 steps on the sphere) and goes through the same path
  as a Region's outline (`searchAreaKind: 'radius'`), so the view fits it
  once and the results arriving later don't move it. The map sets
  `data-search-radius="shown"`, and the legend adds "Within N miles"
  (`map-legend-radius`). Results whose service area covers the point can sit
  outside it.
- **No located results** leave the map on the searched point, or on the
  tenant's default view without one.
- **Pins arriving after the reader has used the map** (a drag, wheel, tap or key
  on it) add their circles without refitting, so the map doesn't move under
  them. Otherwise the map fits the whole search once the pins arrive.

## Maps without circles

A map that gets no `points` draws each of its `markers` as an HTML dot
(`.result-dot`, `map-result-dot`), 20px at every zoom: the primary colour with
a white ring, like a list circle zoomed in. These are the resource page, the
favorites lists, and the search map without a pins request or after a crash.
No map draws teardrop pins.

A favorites dot scrolls the list to its card when clicked, so its id is the
card's `_id`, not the resource id (`favoriteToMarker`). Favorites at one
address aren't grouped: their dots overlap.

## Testing

`e2e/search-map-pins.spec.ts` (project `map-pins`) runs an empty search on
every tenant and, where the page shows a total (not on v2), checks it reads
`1-N of T` with T at most 10,000 (`10,000+` past the cap). The canvas has no DOM, so each time the
map settles (`idle`) it writes `data-zoom`, `data-shown-places` and
`data-shown-counts` (`describeShownPoints`) on its `search-map` container, and
each list circle's focus target is a `map-point` with `data-resources`. The
legend is `map-legend`, its loading row `map-legend-loading`, a shared address's
popup `map-site-popup` with `map-site-popup-resource` links, a single
resource's popup `map-popup` with its `map-popup-resource` button. Both
scenarios zoom in until counts show, then click a list circle (a shared
address, a single resource) and expect no popup: list circles scroll the
list instead. That is the v2 behaviour: on a v1 tenant the popup opens, so these
two scenarios need adjusting per tenant.

The location points are covered in `e2e/search-area.spec.ts` (project
`area-search`): a point search shows `map-search-location` and its legend row;
a radius adds `data-search-radius` and its legend row with one fit, "Any" draws
no circle; a granted Playwright geolocation far from it adds `map-user-location`, and at
the searched point leaves only the green one; an area search shows neither.

## List cap

A v1 list's count and pagination stop at 10,000 so that the list and map cover
the same results. The count reads `1-25 of 10,000+` when more match, a `page`
past the cap shows the last page, and results past 10,000 can't be reached.
Analytics still receive the real total.

A v2 list has no cap: it counts and pages to the last result, which needs
Norse-API #541. Its map pins still stop at 10,000.

## Accessibility

Circles can't take keyboard focus, as they are drawn on the canvas. Each circle
on the list's current page has an invisible DOM marker over it, which takes focus,
shows a focus ring and opens the same popup. The other circles have none: keyboard
and screen reader users reach them by turning the list's page.

## Known limits

- Pins arrive after the list, so the first view of a search shows the page's
  circles first and the others a moment later. 965 pins are about 270 KB
  uncompressed, so 10,000 would be about 2.8 MB, once per search.
- Hybrid search without a taxonomy scope matches the tenant's whole population:
  the query only ranks. Pins then show everything the filters allow, not only
  what is relevant to the query.
