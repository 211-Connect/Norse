# Area search

Picking an area in the location field (a state, county, city or ZIP) searches
that area's shape. Picking an address, or a place the regions index doesn't
have yet, searches a radius around a point, as before.

The filter itself (Region ids, match modes, the `regions` index, what each
mode returns) is the Norse API's: see `docs/area-search.md` in Norse-API. This
doc covers what Norse sends, stores and draws.

## Where it's configured

Payload → Resource Directories → **Search** tab → Search settings:

| Field (label starts "Area search:")                  | Default              | Meaning                                                                 |
| ----------------------------------------------------- | -------------------- | ----------------------------------------------------------------------- |
| `areaMatchMode` — which resources to list             | `located_or_serving` | Which resources an area search returns; see the options below.          |
| `unlocatedInAreaSearch` — resources with no address and no service area | `virtual` | They can't be placed in any area, so each is listed in every area search or in none; see below. |

Columns: `search_search_settings_area_match_mode` (migration
`20261117_105248_area_search_settings`) and
`search_search_settings_unlocated_in_area_search`, enum `unlocated` (migration
`20261118_092914_area_search_unlocated`, which replaced the earlier boolean
`include_unlocated_in_area_search`: `true` became `all`, the rest `virtual`).

Both reach the app as `appConfig.search.areaMatch` /
`appConfig.search.unlocatedInAreaSearch`, and the API as
`search_config.area_match` / `unlocated_in_area_search` in Redis
(`buildHybridSearchConfigCache`). Visitors get no control for them.

| `unlocatedInAreaSearch` | Admin label                  | Resources with no address and no service area                       |
| ----------------------- | ---------------------------- | ------------------------------------------------------------------- |
| `none`                  | Leave them out               | left out                                                            |
| `virtual` (default)     | List virtual services only   | only virtual services (`location.physical_address.type: virtual`)   |
| `all`                   | List all of them             | all, including physical services that are missing their address     |

A virtual service with no service area usually serves everyone, so the
default lists it. A physical one with neither field is missing data.

"Address" here means the resource has a map point (`location.point`);
"serves" means its `service_area` overlaps any part of the area.

| `area_match`         | Admin label                                                                  | with an address                      | without an address    |
| -------------------- | ---------------------------------------------------------------------------- | ------------------------------------ | --------------------- |
| `located`            | Only resources with an address in the area                                   | address in the area                  | left out              |
| `located_or_serving` | Resources with an address in the area, plus resources without an address that serve it | address in the area      | serves the area       |
| `serving`            | Every resource that serves the area, wherever its address is                 | address in the area, or serves it    | serves the area       |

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
/search URL               location, coords, region     (distance: radius mode only)
search page               toFindResourcesQuery → withAreaSettings
  GET /search             region, area_match, unlocated, coords
  GET /search/pins        same params (PINS_PARAMS)
search map                useRegionArea(region) → /api/region-area → GET /regions/:id
                          outline under the circles, view fits it, no user pin
```

- **Which hits are areas.** The API sets `region_id` on Mapbox `region`,
  `district`, `postcode` and `place` hits it can match to the regions index.
  Everything else (addresses, POIs, cities not seeded yet, OpenCage) has no
  `region_id` and stays a point search.
- **URL.** `region` is a slot of the search intent (`intent/slots.ts`).
  `applyWriterRules` writes it only with a location and a valid id. `coords`
  stay: they are the distance-sort origin and the centre of a radius.
  `distance` stays beside a `region` only for a town or ZIP radius search.
- **In or radius (v2).** The control on the location line offers "In <place>"
  (default) and the tenant's radius values for a town or ZIP; county and state
  show "In <place>" only. `region` stays in the URL, and the request drops it
  when `distance` is above 0 (`searchedRegion`), so the API searches a circle
  and the map draws no outline. A newly picked place starts at "In".
- **Radius (v1).** The filter panel's distance select hides while
  `searchRegion` is set.
- **Deep links.** `?location=…` with no coords is geocoded on the server
  (`navigateToSearchWithCoords`); a hit with `region_id` also gets `region`. A
  URL with `region` and no coords is searched as is.
- **Returning visitors.** `user-pref-region-id` is restored with the location
  by `searchLinkCorrectionMiddleware` and `search-state-sync`, and only with
  it: a URL with its own location never takes the cookie's region.
- **Map.** `region` comes from the search results context (what the server
  searched), not the atom (what is typed). `/api/region-area` caches the
  outline in Redis for a day under `region_area:<id>` (boundaries are the same
  for every tenant) and in the browser for a day. On failure the map frames
  the results as before.

## Search widget

Norse-Search-Widget calls the same `GET /geocoding/forward` and, for a hit with
a `region_id`, adds `region` to the `/search` link it opens and leaves out
`distance` (its radius select hides). "Use my location" and hits without a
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
and region match the saved location. The region is the `searchRegion` atom
when the search is submitted, and the URL's `region` (what the server searched)
for the results events.

| Property           | Area search            | Radius search | No location |
| ------------------ | ---------------------- | ------------- | ----------- |
| `searchMode`       | `area`                 | `radius`      | empty       |
| `searchRegionId`   | e.g. `county:53033`    | empty         | empty       |
| `searchRegionType` | `state` / `county` / `place` / `zip` | empty | empty |

For an area search `coords` is one point inside the area, so only the levels
the area fixes are kept: a state search sends none of city/ZIP/county, a county
search only the county, a place search the city and county, and a ZIP search
takes its ZIP from the id. State searches skip search-location reverse
geocoding. This keeps a state search from being counted in the "Searches by
county" and "Searches by zip code" widgets under whichever county holds its
centre.

GTM (`google-tag-manager.ts`): `search` and `norse_search` carry `region_id`.
`search` also keeps `region`, which is the `user-pref-region` cookie (Mapbox
state name), not the region id.

Norse-API CSV export reverse-geocodes historical rows when city/ZIP/county
metadata is missing. It does not apply the area scoping described above, so
centroid metadata can reappear in exported area-search rows. Analytics widgets
do not group by `searchRegionId`.

## Printable directories

The default location stores `defaultQueryConfig.regionId` when the picked
place has one, and an optional `areaMatch` (null: the site default). With a
region the radius field is replaced by a "Which resources to list" select,
and no radius is saved. Query sources saved from an area search store
`region` with their `coords` and no `distance`.

`withDefaultQueryParams` mirrors the API: the directory's region applies to
sources with neither `region` nor `coords`, and no radius is added then.
`getLocationConflict` / `matchesDefaultLocation` compare region ids when both
sides have one.

## Removed

`POST /search` (`findResourcesV2`, `buildSearchRequest`, the bbox rectangle)
and `NEXT_PUBLIC_ADVANCED_GEOSPATIAL_FILTERING_FEATURE_FLAG`, which only MBOA
had on. MBOA area picks now use `region` like every tenant.
