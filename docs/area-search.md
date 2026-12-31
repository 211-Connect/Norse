# Area search

Picking an area in the location field (a state, county, city or ZIP) searches
that area's shape. It starts at "Area only"; the radius select adds miles past
the area's outline (1–100). Picking an address, or a place the regions index
doesn't have yet, searches a radius around a point, as before.

The rule: a resource is listed if its service area overlaps the area or its
address is in it. With a radius it is also listed if its address is within
that many miles of the area's edge (`radius_match=located`, the default) or,
with `serving`, if its service area reaches into that band. Adding miles never
removes results.

The filter itself (Region ids, the grown shape, the `regions` index) is the
Norse API's: see `docs/area-search.md` in Norse-API. The API builds and caches
the grown shape; Norse sends only `region` + `distance`, and fetches the shape
only to draw it. This doc covers what Norse sends, stores and draws.

## Where it's configured

Payload → Resource Directories → **Search** tab → Search settings:

| Field                                                 | Default    | Meaning                                                                 |
| ----------------------------------------------------- | ---------- | ----------------------------------------------------------------------- |
| `radiusMatch` — "Radius: what it reaches"             | `located`  | With a radius past an area: `located` ("Services with an address within the radius") or `serving` ("Services whose service area reaches into the radius", instead of addresses). Either way the area itself lists every service located in it or serving it. |
| `unlocatedInAreaSearch` — resources with no address and no service area | `virtual` | They can't be placed in any area, so each is listed in every area search or in none; see below. |

Columns: `search_search_settings_radius_match`, enum `radius_match` (migration
`20261208_075334_area_search_radius`) and
`search_search_settings_unlocated_in_area_search`, enum `unlocated` (migration
`20261118_092914_area_search_unlocated`, which replaced the earlier boolean
`include_unlocated_in_area_search`: `true` became `all`, the rest `virtual`).

Both reach the app as `appConfig.search.radiusMatch` /
`appConfig.search.unlocatedInAreaSearch`, and the API as
`search_config.radius_match` / `unlocated_in_area_search` in Redis
(`buildHybridSearchConfigCache`). Visitors get no control for them.

`areaMatchMode` (column `search_search_settings_area_match_mode`) is retired:
the field is hidden and nothing reads it. Its column stays for one release so
a rollback still boots; drop it in the next migration.

| `unlocatedInAreaSearch` | Admin label                  | Resources with no address and no service area                       |
| ----------------------- | ---------------------------- | ------------------------------------------------------------------- |
| `none`                  | Leave them out               | left out                                                            |
| `virtual` (default)     | List virtual services only   | only virtual services (`location.physical_address.type: virtual`)   |
| `all`                   | List all of them             | all, including physical services that are missing their address     |

A virtual service with no service area usually serves everyone, so the
default lists it. A physical one with neither field is missing data.

"Address" here means the resource has a map point (`location.point`);
"serves" means its `service_area` overlaps any part of the area.

"Serves" is always "overlaps". A "covers the whole area" option is not built:
Elasticsearch `contains` fails on today's data because the Region shapes
(simplemaps) and service areas (boundaries.io tiles) don't share edges
(`state:WA` contains 0 WA services; overlaps 15,669). It would need a
slightly shrunken copy of each Region shape in the `regions` index.

## Flow

```text
location field commit (location-search-bar.tsx)
  geocode hit.region_id ── e.g. county:53033, from GET /geocoding/forward
    → searchRegion atom, user-pref-region-id cookie
/search URL               location, coords, region, distance (1–100, absent = Area only)
search page               toFindResourcesQuery → withAreaSettings
  GET /search             region, distance + radius_match (only when > 0), unlocated, coords
  GET /search/pins        same params (PINS_PARAMS)
search map                useRegionArea(region, miles) → /api/region-area → GET /regions/:id?distance=
                          outline, plus the grown shape as a lighter dashed outline;
                          view fits the grown shape once, no location points
```

- **Region ids.** `state:WA`, `county:53033`, `place:<7-digit Census GEOID>`,
  `place:gnis:<8-digit GNIS id>` (a rural community that is not a Census
  place, e.g. Mazama, WA) or `zip:98101`. `isRegionId`
  (`src/types/areaSearch.ts`) is the one check; an id it refuses is dropped
  from the search. The search widget has its own copy of the pattern
  (`fetch-mapbox-locations.ts`): change both.
- **Which hits are areas.** The API sets `region_id` on Mapbox `region`,
  `district`, `postcode` and `place` hits it can match to the regions index.
  Everything else (addresses, POIs, cities not seeded yet, OpenCage) has no
  `region_id` and stays a point search.
- **URL.** `region` is a slot of the search intent (`intent/slots.ts`).
  `applyWriterRules` writes it only with a location and a valid id; with it,
  `distance` is written only when it is 1–100 (capped at 100, dropped for 0).
  `coords` stay: they are the distance-sort origin.
- **Radius.** The distance select shows for areas too, with "Area only" (`0`)
  first and options up to 100. Picking an area resets it to "Area only";
  going back to an address restores the visitor's saved radius or the tenant
  default (`startingDistance`). The `user-pref-distance` cookie holds an
  address search's radius only, so a shared area link never picks up a
  visitor's radius, and searching an area leaves the saved radius alone.
  `areaDistance` (`types/areaSearch.ts`) is the one place
  that reads an area radius (whole miles, 1–100).
- **Radius explainer.** Under the select on the v1 search page (they share one
  card; v2 doesn't show it), an area search
  shows one line (`RadiusExplainer`, `data-testid="radius-explainer"`) saying
  everything the search lists, not only what the radius adds, per the
  tenant's `radiusMatch`:

  | Radius    | `located` (default)                                                  | `serving`                                                                        |
  | --------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
  | Area only | Showing services located in this area or serving it.                 | same                                                                             |
  | N miles   | Showing services located within N miles of this area, or serving it. | Showing services located in this area, or serving places within N miles of it. |

  A point search (an address) gets a line too, as its radius works the other
  way round: Norse sends no `geo_type`, so Norse-API's default lists only
  services whose service area contains the searched point, and a radius
  narrows those to the ones located within it (services with no address
  stay). "Any" therefore lists more than "2 miles":

  | Radius  | Point search                                                                   |
  | ------- | ------------------------------------------------------------------------------ |
  | Any     | Showing services that serve this location, wherever they are based.           |
  | N miles | Showing services that serve this location and are based within N miles of it. |

  Strings `radius_hint_*` in `page-search.json`.
- **Deep links.** `?location=…` with no coords is geocoded on the server
  (`navigateToSearchWithCoords`); a hit with `region_id` also gets `region`. A
  URL with `region` and no coords is searched as is.
- **Returning visitors.** `user-pref-region-id` is restored with the location
  by `searchLinkCorrectionMiddleware` and `search-state-sync`, and only with
  it: a URL with its own location never takes the cookie's region.
- **Suggestions.** The geocoder gets the tenant's map center as `proximity`
  (`geocodeProximity`, one decimal), so "Rochester" on a Minnesota site lists
  Rochester, Minnesota first; links geocoded on the server use it too. It only
  ranks, it never filters, and an exact name elsewhere can still come first
  ("Erie County" lists New York's before Pennsylvania's). A center that is not
  a valid `[lng, lat]` pair sends none.
- **Typed, not picked.** In the v1 search dialog, Search or Enter on a typed
  place waits for the suggestions and searches the first one
  (`commitAfterLoad`, `uncommittedRef`). An emptied field offers no places, so
  it searches everywhere. A saved place is cleared whole by the first key, even
  before its suggestions have loaded (`valueCommitted`).
- **Leaving the dialog.** On a results page, Back or Escape puts back the place
  and radius the results are for (`locationState`, location cookies). On the
  home page a picked place stays saved.
- **Map.** `region` and `regionMiles` come from the search results context
  (what the server searched), not the atoms (what is typed). With miles the
  grown shape (`reach_geometry` from the API) is drawn under the outline in a
  lighter blue, dashed (`SEARCH_REACH_*` in `map-shared.tsx`), the view fits
  it, and the legend adds "Within N mi of X" (`map-legend-reach`); the map
  sets `data-search-reach="shown"`. `/api/region-area` caches in Redis for a
  day under `region_area:<id>` (outline only) or `region_area:<id>:<miles>`
  (boundaries are the same for every tenant), and in the browser for a day.
  An answer with miles but no grown shape (an API without the radius, or a
  shape it could not build) is not cached, so deploying Norse before the API
  doesn't leave the radius undrawn for a day.
- **One move to the area.** The outline loads after the results, so while a
  region is in the URL and its outline is on its way the map does not fit the
  results (`awaitSearchArea`): it stays where it was under a dark veil with white
  "Loading area…" (`map-area-loading`, `data-shown`), then fits the outline
  once and the veil fades. The veil fades in only after 150 ms, so an outline
  from the cache never flashes it. If the outline request fails, the results
  frame the view as for a point search. Every fit adds one to the map's
  `data-fit-count`, which e2e reads (`an area link moves the map once`).
- **No location points.** An area search shows neither the searched point nor
  the visitor's device: the outline is the search's place (docs/map-pins.md).
  On failure the map frames the results as before.
- **Landing pages.** A landing page reads `?distance=` in place (no redirect
  to `/search`); a page with it is `noindex`, with its canonical on the plain
  URL, which stays "Area only". Warm-up and coverage count the plain page.

## Search widget

Norse-Search-Widget calls the same `GET /geocoding/forward` and, for a hit with
a `region_id`, adds `region` to the `/search` link it opens. Its radius select
stays: picking an area sets it to "Area only", and any other choice is sent as
`distance` (miles past the outline). "Use my location" and hits without a
`region_id` still send `coords` + `distance`. Widget builds before this change
send no `region`, so their area picks stay radius searches.

## Analytics

`buildSearchLocationPayload` (`shared/lib/search-location-meta.ts`) builds the
location part of the Umami `search_text` / `search_taxonomy` /
`search_hybrid` and `search_zero_results` events. On location commit, the
selected forward-geocode result is retained with the search state and saved in
the `USER_PREF_*` location cookies. Matching coordinates reuse its city,
postcode and district; missing metadata falls back to reverse geocoding. The
results page restores that metadata from cookies only when the URL coordinates
and region match the saved location; a URL naming another place (back, forward,
a shared link) drops the saved metadata (`syncUrlLocationCookies`). The region is the `searchRegion` atom
when the search is submitted, and the URL's `region` (what the server searched)
for the results events.

| Property           | Area search            | Radius search | No location |
| ------------------ | ---------------------- | ------------- | ----------- |
| `searchMode`       | `area`                 | `radius`      | empty       |
| `searchRegionId`   | e.g. `county:53033`    | empty         | empty       |
| `searchRegionType` | `state` / `county` / `place` / `zip` | empty | empty |
| `searchRadius`     | miles past the outline, `0` for Area only | miles, `0` for Any | `0` |

For an area search `coords` is one point inside the area, so only the levels
the area fixes are kept: a state search sends none of city/ZIP/county, a county
search only the county, a place search the city and county, and a ZIP search
takes its ZIP from the id. State searches skip search-location reverse
geocoding. This keeps a state search from being counted in the "Searches by
county" and "Searches by zip code" widgets under whichever county holds its
centre.

GTM (`google-tag-manager.ts`): only the fields in `TAG_MANAGER_FIELDS` reach the
data layer. `region_id` and `search_radius` are not in that list. `search` keeps
`region`, which is the `user-pref-region` cookie (Mapbox state name), not the
region id. The click events that `analytics.ts` pushes for Matomo are not
filtered.

Norse-API CSV export reverse-geocodes historical rows when city/ZIP/county
metadata is missing. It does not apply the area scoping described above, so
centroid metadata can reappear in exported area-search rows. Analytics widgets
do not group by `searchRegionId`.

## Printable directories

The default location stores `defaultQueryConfig.regionId` when the picked
place has one. With a region the radius field reads "Miles past the area"
(max 100; blank is Area only) and the general info card shows it, or "Area
only". The app never sends `areaMatch` (the edit dialog saves it as null; the
API ignores it). Query sources saved from an area search store `region` with
their `coords` (the distance-sort origin, as on `/search`) and always a
`distance`: 1–100, or `0` for "Area only", so a saved source overrides the
directory's radius along with its location.

`withDefaultQueryParams` mirrors the API: the directory's region applies to
sources with neither `region` nor `coords`, and its radius (capped at 100)
applies to any source without its own `distance`.
`getLocationConflict` compares region ids when both sides have one;
`matchesDefaultLocation` also compares the miles past the area.

## Removed

`POST /search` (`findResourcesV2`, `buildSearchRequest`, the bbox rectangle)
and `NEXT_PUBLIC_ADVANCED_GEOSPATIAL_FILTERING_FEATURE_FLAG`, which only MBOA
had on. MBOA area picks now use `region` like every tenant.
