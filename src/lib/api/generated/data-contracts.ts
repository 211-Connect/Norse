/* eslint-disable */
/* tslint:disable */
// @ts-nocheck
/*
 * ---------------------------------------------------------------
 * ## THIS FILE WAS GENERATED VIA SWAGGER-TYPESCRIPT-API        ##
 * ##                                                           ##
 * ## AUTHOR: acacode                                           ##
 * ## SOURCE: https://github.com/acacode/swagger-typescript-api ##
 * ---------------------------------------------------------------
 */

export interface TopicSubtopicConfigItemDto {
  id?: string;
  name: string;
  names: Record<string, string>;
  queryType?: string;
  query?: string;
  href?: string;
  target?: string;
}

export interface TopicConfigItemDto {
  id?: string;
  name: string;
  names: Record<string, string>;
  image?: string;
  href?: string;
  target?: string;
  subtopics: TopicSubtopicConfigItemDto[];
}

export interface TopicsConfigResponseDto {
  tenantId: string;
  iconSize: string;
  imageBorderRadius: string;
  backText?: string;
  backTexts: Record<string, string>;
  customHeading?: string;
  customHeadings: Record<string, string>;
  list: TopicConfigItemDto[];
}

export interface SuggestionConfigItemDto {
  id?: string;
  taxonomies: string;
  value: string;
  values: Record<string, string>;
}

export interface SuggestionsConfigResponseDto {
  tenantId: string;
  suggestions: SuggestionConfigItemDto[];
}

export interface AllTenantConfigResponseDto {
  /** @example ["en","es"] */
  locales: string[];
  /** Facets configuration with localized names keyed by locale */
  facets: {
    /** @example "age_groups" */
    facet?: string;
    /** @example "Age Groups" */
    name?: string;
    [key: string]: any;
  }[];
  topics: TopicsConfigResponseDto;
  suggestions: SuggestionsConfigResponseDto;
  /** Hybrid search configuration */
  hybridSearchConfig?: object | null;
  /** Orchestration configuration */
  orchestrationConfig?: object | null;
}

export interface TaxonomyItemDto {
  /**
   * Unique identifier of the taxonomy term
   * @example "ee9dd652-19d7-5226-bd7c-3c01f8144f2a"
   */
  id: string;
  /**
   * Taxonomy code
   * @example "FT-2700.9500"
   */
  code: string;
  /**
   * Taxonomy term name
   * @example "Will Preparation Assistance"
   */
  name: string;
}

export interface TaxonomyResponseDto {
  /**
   * Total number of matching results
   * @example 40
   */
  total: number;
  /**
   * Current page number
   * @example 1
   */
  page: number;
  /** Array of taxonomy items */
  items: TaxonomyItemDto[];
}

export interface ServiceDto {
  name: string;
  alert: string | null;
  /**
   * The alert's post date (the service's alert_start custom attribute), ISO YYYY-MM-DD.
   * @example "2026-09-08"
   */
  alert_start_date: string | null;
  alternate_name: string | null;
  description: string | null;
  summary: string | null;
  eligibility: string | null;
  application_process: string | null;
}

export interface PhysicalAddressDto {
  address_1: string | null;
  address_2: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
}

export interface LocationDto {
  name: string;
  alternate_name: string | null;
  description: string | null;
  summary: string | null;
  point: object | null;
  physical_address: PhysicalAddressDto | null;
}

export interface OrganizationDto {
  id: string | null;
  name: string;
  alternate_name: string | null;
  description: string | null;
  summary: string | null;
}

export interface TaxonomyDto {
  code: string;
  name: string;
  description: string | null;
}

export interface SearchSource {
  id: string;
  service_at_location_id: string;
  name: string;
  description: string | null;
  summary: string | null;
  phone: string | null;
  url: string | null;
  email: string | null;
  schedule: string | null;
  service_area: object | null;
  service: ServiceDto;
  location: LocationDto;
  organization: OrganizationDto;
  taxonomies: TaxonomyDto[];
  facets: object;
  tenant_id: string;
  priority: number;
  pinned: boolean;
  attribution: string;
}

export interface SearchHit {
  _index: string;
  _id?: string;
  _score?: number | null;
  _routing: string | null;
  _source?: SearchSource;
  sort: number[] | null;
  /** v2 only. Sent need codes this service matches, in sent order. Present only when the call sent needs. */
  matched_needs?: string[];
}

export interface SearchHitsContainer {
  /** @example {"value":100,"relation":"eq"} */
  total: object;
  max_score: number | null;
  hits: SearchHit[];
}

export interface RelevanceCutoffDto {
  /** Whether results were actually removed. `false` means the strategy ran and declined to cut — not that it failed. */
  applied: boolean;
  /** Why nothing was cut, when `applied` is false. `no_elbow`: nothing scored meaningfully below the threshold, so the distribution is flat and returning everything is the honest answer. `below_min_keep`: the matched set is already smaller than the floor. `cut_too_large`: the cut point was located exactly, but keeps more results than are worth enumerating, so nothing was trimmed — "found it, too big", not "could not find it". */
  reason: "no_elbow" | "below_min_keep" | "cut_too_large" | null;
  /** Results kept. Equals `matched_before_cutoff` when `applied` is false. */
  kept: number;
  /** Results the query matched before trimming — the number `hits.total` would have reported with `relevance_cutoff=off`. Kept on the wire because a cutoff hides results rather than reordering them; a consumer needs to be able to say "18 of 1,200 shown". */
  matched_before_cutoff: number;
  /** Score of the last kept result **on the cutoff probe’s scale, which is not the scale of `_score` in `hits`**. The probe ranks on semantic and lexical signal only — it omits the distance decay (0–25 points) and the priority boost that the main query adds — so this value is systematically lower than the score of the same document in the response, and the two must not be compared. It is comparable across responses, which is what it is for: evaluating the shipped threshold retroactively against real traffic. */
  cutoff_score: number | null;
  /** How many results scored above the threshold — the size of the cut that was located, whether or not it was applied. Counted over the whole matched set, not a fixed window. */
  candidates_examined: number;
}

export interface LatLngDto {
  /** @example 39.0086 */
  lat: number;
  /** @example -94.3462 */
  lng: number;
}

export interface RegionSummaryDto {
  /** @example "county:29095" */
  id: string;
  type: "state" | "county" | "place" | "zip";
  /** @example "Jackson County, MO" */
  name: string;
  /**
   * Postal code of the state.
   * @example "MO"
   */
  state: string;
  /** A representative point, e.g. to bias an address search. */
  centroid?: LatLngDto;
}

export interface ResolvedLocationDto {
  /** The Regions searched, in the order asked. */
  regions: RegionSummaryDto[];
  /**
   * Miles past the outline that were searched; 0 for the area only. Draw the grown outline with `GET /regions/:id?distance=`.
   * @example 10
   */
  distance: number;
  /** What the radius reached: as sent, else the tenant default. Applies only when `distance` > 0. */
  radius_match: "located" | "serving";
  /** The `unlocated` applied: as sent, else the tenant default. */
  unlocated: "none" | "virtual" | "all";
}

export interface SearchResponseDto {
  search: SearchHitsContainer;
  facets: string[];
  relevance_cutoff?: RelevanceCutoffDto | null;
  resolved_location?: ResolvedLocationDto;
}

export interface SearchPinDto {
  /** Document id, the same `_id` as a list hit. */
  id: string;
  /** Present on v2 pins only. The service this location belongs to. Pins that share it are copies of one service. */
  service_id?: string | null;
  service_at_location_id: string | null;
  name: string | null;
  physical_address: PhysicalAddressDto | null;
  /**
   * Longitude, latitude
   * @maxItems 2
   * @minItems 2
   * @example [-77.43,37.54]
   */
  coordinates: number[];
  /** Present on a folded search. Pins and hits with the same `group_key` are locations of one service. */
  group_key?: string;
}

export interface SearchPinsResponseDto {
  /** Located documents matching the search. Classic search counts up to 10000. */
  total: number;
  /** Whether matches past the pin limit were cut. */
  truncated: boolean;
  pins: SearchPinDto[];
}

export interface AiSearchOptionDto {
  code: string;
  score: number;
  /** Whether this need should be pre-selected in UI */
  pre_selected: boolean;
  /** Number of results for this need */
  results_count: number | null;
}

export interface AiSearchPredictResponseDto {
  scenario:
    | "search"
    | "clarify_low_info"
    | "clarify_multiple_labels"
    | "search_and_notify_low_info"
    | "search_and_notify_low_confidence";
  hsis_taxonomies: string[];
  options: AiSearchOptionDto[];
}

export interface AiSearchReRankResponseDto {
  hsis_taxonomies: string[];
}

export interface ForwardGeocodeResponseDto {
  /**
   * Type of the result
   * @example "coordinates"
   */
  type: "coordinates" | "invalid";
  /**
   * Formatted address
   * @example "123 Main St, New York, NY 10001, United States"
   */
  address: string;
  /**
   * Coordinates [longitude, latitude]
   * @example [-74.006,40.7128]
   */
  coordinates: number[];
  /**
   * Postcode of the location
   * @example "10001"
   */
  postcode?: string;
  /**
   * Place/city name
   * @example "New York"
   */
  place?: string;
  /**
   * District name
   * @example "Manhattan"
   */
  district?: string;
  /**
   * Region/state name
   * @example "New York"
   */
  region?: string;
  /**
   * The hit's own name, without its context (Mapbox only), e.g. `Seattle`, `King County` or `98101`.
   * @example "Seattle"
   */
  name?: string;
  /**
   * Postal code of the US state, e.g. `WA`.
   * @example "WA"
   */
  state_code?: string;
  /**
   * County name only, never a suburb or neighbourhood (OpenCage only), e.g. `King County`.
   * @example "King County"
   */
  county?: string;
  /**
   * Two-digit FIPS code of the US state (OpenCage only), e.g. `53`. Missing outside the US.
   * @example "53"
   */
  state_fips?: string;
  /**
   * Five-digit FIPS code of the county (OpenCage only), e.g. `53033`. Missing outside the US, and where OpenCage has none, e.g. San Francisco.
   * @example "53033"
   */
  county_fips?: string;
  /**
   * Country name
   * @example "United States"
   */
  country?: string;
  /**
   * Array of feature types
   * @example ["address"]
   */
  place_type?: string[];
  /**
   * Bounding box [minLng, minLat, maxLng, maxLat]
   * @example [-74.007,40.712,-74.005,40.714]
   */
  bbox?: number[];
  /**
   * Id of the Region this hit is an area of (Mapbox only): `region` → state, `district` → county, `place` → city or CDP of the same name, `postcode` → ZIP. Pass it to `GET /search` as `region`. `null` for a point (address, POI, neighborhood, locality) and for an area with no Region yet (e.g. a city not seeded, a PO-box ZIP) — search those with `coords` and `distance`. See docs/area-search.md.
   * @example "county:53077"
   */
  region_id?: string | null;
}

export interface ReverseGeocodeResponseDto {
  /**
   * Type of the result
   * @example "coordinates"
   */
  type: "coordinates" | "invalid";
  /**
   * Formatted address
   * @example "123 Main St, New York, NY 10001, United States"
   */
  address: string;
  /**
   * Coordinates [longitude, latitude]
   * @example [-74.006,40.7128]
   */
  coordinates: number[];
  /**
   * Postcode of the location
   * @example "10001"
   */
  postcode?: string;
  /**
   * Place/city name
   * @example "New York"
   */
  place?: string;
  /**
   * District name
   * @example "Manhattan"
   */
  district?: string;
  /**
   * Region/state name
   * @example "New York"
   */
  region?: string;
  /**
   * The hit's own name, without its context (Mapbox only), e.g. `Seattle`, `King County` or `98101`.
   * @example "Seattle"
   */
  name?: string;
  /**
   * Postal code of the US state, e.g. `WA`.
   * @example "WA"
   */
  state_code?: string;
  /**
   * County name only, never a suburb or neighbourhood (OpenCage only), e.g. `King County`.
   * @example "King County"
   */
  county?: string;
  /**
   * Two-digit FIPS code of the US state (OpenCage only), e.g. `53`. Missing outside the US.
   * @example "53"
   */
  state_fips?: string;
  /**
   * Five-digit FIPS code of the county (OpenCage only), e.g. `53033`. Missing outside the US, and where OpenCage has none, e.g. San Francisco.
   * @example "53033"
   */
  county_fips?: string;
  /**
   * Country name
   * @example "United States"
   */
  country?: string;
  /**
   * Array of feature types
   * @example ["address"]
   */
  place_type?: string[];
  /**
   * Bounding box [minLng, minLat, maxLng, maxLat]
   * @example [-74.007,40.712,-74.005,40.714]
   */
  bbox?: number[];
}

export interface ShortUrlResponseDto {
  /**
   * For `GET /short-url/:id`, the original URL the short ID resolves to. For `POST /short-url`, the fully-qualified short URL that was found or created.
   * @example "https://example.org/share/aBcD1234EfGh"
   */
  url: string;
}

export interface CreateShortUrlDto {
  /**
   * The absolute HTTP(S) URL to shorten. An existing short URL is reused if one already exists for this URL.
   * @example "https://example.org/resource/1"
   */
  url: string;
}

export interface HealthResponseDto {
  /** @example "up" */
  status: "up";
  /**
   * The Norse-API release serving this request: its git release tag, or `<branch>-<commit>` for a non-release build, or `unknown` when the build did not record one. Not the API contract version (`x-api-version`). Every response also carries it in the `x-norse-api-release` header.
   * @example "v1.3.0"
   */
  release: string;
  /**
   * The git commit the release was built from, or `unknown`.
   * @example "30048b24e37b4c1f8a2e5d6b7c8d9e0f1a2b3c4d"
   */
  commit: string;
}

export type CreateFavoriteDto = object;

export type CreateFavoriteListDto = object;

export interface SyncFavoriteListDto {
  /**
   * Resource IDs stored locally that should be matched against the authenticated user favorite lists.
   * @example ["resource-1","resource-2"]
   */
  resourceIds: string[];
}

export interface FavoriteListSyncResponseDto {
  id: string;
  name: string;
  description: string;
  privacy: string;
  ownerId: string;
  /** Whether the list contains the specified resource (only present when resource_id is provided) */
  containsResource?: boolean;
  favorites: string[];
}

export interface FavoriteListItemDto {
  id: string;
  name: string;
  description: string;
  privacy: string;
  ownerId: string;
  /** Whether the list contains the specified resource (only present when resource_id is provided) */
  containsResource?: boolean;
}

export interface FavoriteListResponseDto {
  /**
   * Total number of matching results
   * @example 40
   */
  total: number;
  /**
   * Current page number
   * @example 1
   */
  page: number;
  items: FavoriteListItemDto[];
}

export interface ResourceLocationOpenApiDto {
  /** @example "Point" */
  type: string;
  /** @example [-106.0746,42.1485] */
  coordinates: number[];
}

export interface ResourceAddressOpenApiDto {
  address_1: string;
  address_2?: string;
  city: string;
  stateProvince: string;
  postalCode: string;
  country: string;
  type: string;
  rank: number;
}

export interface ResourcePhoneNumberOpenApiDto {
  type: string;
  number: string;
  rank: number;
  description?: string;
}

export interface ResourceQualityLinkOpenApiDto {
  url: string;
  displayText: string;
  subheadingText?: string;
}

export interface ResourceContactsOpenApiDto {
  id: string;
  name: string;
  title?: string;
  email?: string;
  phones?: ResourcePhoneNumberOpenApiDto[];
  priority: number;
  rank: number;
}

export interface ResourceTaxonomyOpenApiDto {
  code?: string;
  name?: string;
}

export interface ResourceFacetOpenApiDto {
  code: string;
  taxonomyName: string;
  termName: string;
}

export interface ResourceTranslationOpenApiDto {
  locale?: string;
  displayName?: string;
  serviceName?: string;
  serviceSummary?: string;
  serviceDescription?: string;
  organizationDescription?: string;
  languages?: string[];
  hours?: string;
  hoursDescription?: string;
  fees?: string;
  interpretationServices?: string;
  applicationProcess?: string;
  requiredDocuments?: string[];
  eligibilities?: string;
  serviceAreaDescription?: string;
  transportation?: string;
  accessibility?: string;
  alert?: string;
  /**
   * The alert's post date (the service's alert_start custom attribute), ISO YYYY-MM-DD.
   * @example "2026-09-08"
   */
  alertStartDate?: string;
  linkQualityUrls?: ResourceQualityLinkOpenApiDto[];
  phoneNumbers?: ResourcePhoneNumberOpenApiDto[];
  contacts?: ResourceContactsOpenApiDto[];
  taxonomies?: ResourceTaxonomyOpenApiDto[];
  facets?: ResourceFacetOpenApiDto[];
  attributeValues?: Record<string, any>;
}

export interface TransformedResourceOpenApiDto {
  _id: string;
  serviceAtLocationId?: string;
  originalId?: string;
  phone?: string;
  address?: string;
  displayName?: string;
  displayPhoneNumber?: string;
  website?: string;
  organizationUrl?: string;
  email?: string;
  organizationName?: string;
  organizationAlternateName?: string;
  location?: ResourceLocationOpenApiDto;
  locationName?: string;
  addresses?: ResourceAddressOpenApiDto[];
  phoneNumbers?: ResourcePhoneNumberOpenApiDto[];
  languages?: string[];
  serviceAreaName?: string;
  /** Service area geometry + metadata */
  serviceArea?: Record<string, any>;
  attribution?: string;
  createdAt?: string;
  updatedAt?: string;
  lastAssuredDate?: string;
  tenantId?: string;
  tenant_id?: string;
  translation?: ResourceTranslationOpenApiDto;
  facetsEn?: ResourceFacetOpenApiDto[];
}

export interface FavoriteListDetailResponseDto {
  id: string;
  name: string;
  description: string;
  privacy: string;
  ownerId: string;
  /** Whether the list contains the specified resource (only present when resource_id is provided) */
  containsResource?: boolean;
  /** Resolved favorite resources */
  favorites: TransformedResourceOpenApiDto[];
}

export type UpdateFavoriteListDto = object;

export interface ResourceTitlesDto {
  /**
   * Array of resource UUIDs
   * @maxItems 100
   * @minItems 1
   * @example ["550e8400-e29b-41d4-a716-446655440000"]
   */
  ids: string[];
}

export interface ResourceBatchDto {
  /**
   * Array of resource UUIDs to fetch
   * @maxItems 100
   * @minItems 1
   * @example ["550e8400-e29b-41d4-a716-446655440000","550e8400-e29b-41d4-a716-446655440001"]
   */
  ids: string[];
}

export interface ResourceBatchErrorDto {
  /**
   * The resource ID that failed
   * @example "550e8400-e29b-41d4-a716-446655440000"
   */
  id: string;
  /**
   * Error reason
   * @example "Resource not found"
   */
  reason: string;
  /**
   * HTTP status code
   * @example 404
   */
  statusCode: number;
}

export interface ResourceBatchMetaDto {
  /**
   * Requested IDs count
   * @example 2
   */
  requested: number;
  /**
   * Successfully resolved resources count
   * @example 1
   */
  successful: number;
  /**
   * Failed IDs count
   * @example 1
   */
  failed: number;
}

export interface ResourceBatchResponseDto {
  /**
   * Successfully fetched resources, keyed by resource ID
   * @example {"550e8400-e29b-41d4-a716-446655440000":{"_id":"550e8400-e29b-41d4-a716-446655440000","displayName":"Example Resource"}}
   */
  data: Record<string, TransformedResourceOpenApiDto>;
  /**
   * Failed resource IDs with error details
   * @example [{"id":"550e8400-e29b-41d4-a716-446655440001","reason":"Resource not found","statusCode":404}]
   */
  errors: ResourceBatchErrorDto[];
  /** Metadata about the batch operation */
  meta: ResourceBatchMetaDto;
}

export interface ResourceIdDto {
  /**
   * Service-at-location id, the id in resource detail URLs (`/search/<id>`).
   * @example "96dd2e4d-d313-5517-a2c6-0cd7950ee631"
   */
  id: string;
  /**
   * When the record's content last changed (ISO 8601, UTC), from `_sync.contentChangedAt`. Null when the record does not carry it.
   * @format date-time
   * @example "2026-12-09T11:39:46.069Z"
   */
  contentChangedAt: string | null;
}

export interface ResourceIdPageDto {
  /** One page of the tenant’s resources, in ascending `id` order. Shared records are included: each tenant holds its own copy. */
  items: ResourceIdDto[];
  /** Pass as `cursor` to get the next page; null on the last page. */
  nextCursor: string | null;
}

export interface OrganizationSuggestionItemDto {
  organization_id: string;
  name: string;
  city: string | null;
  state: string | null;
}

export interface SuggestionCombinedResponseDto {
  taxonomies: TaxonomyItemDto[];
  organizations: OrganizationSuggestionItemDto[];
}

export interface OrganizationLocationDto {
  address_1: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
}

export interface OrganizationSearchSourceDto {
  organization_id: string;
  tenant_id: string;
  resource_writer_id: string;
  name: string;
  alternate_name: string | null;
  email: string | null;
  website: string | null;
  phone: string | null;
  location: OrganizationLocationDto | null;
}

export interface OrganizationSearchHitDto {
  _index: string;
  _id: string;
  _score: number | null;
  _source: OrganizationSearchSourceDto;
}

export interface OrganizationSearchResponseDto {
  took: number;
  timed_out: boolean;
  total: number;
  page: number;
  limit: number;
  hits: OrganizationSearchHitDto[];
}

export interface TranslationDto {
  ID: string | null;
  LOCALE: string | null;
  DESCRIPTION: string | null;
  IS_CANONICAL: boolean | null;
}

export interface PhoneDto {
  ID: string;
  ORIGINAL_ID: string | null;
  NUMBER: string | null;
  TYPE: string | null;
  /** Rank, not a score: **0 is the primary phone** and larger numbers are progressively less preferred. 0 is always a voice line; fax appears from 1 down. See docs/phone-and-address-rank.md — the equivalent field on addresses is 1-based, which has already caused one bug. */
  PRIORITY?: number | null;
  TRANSLATIONS: TranslationDto[];
}

export interface ContactDto {
  ID: string;
  ORIGINAL_ID: string | null;
  NAME: string | null;
  TITLE: string | null;
  EMAIL: string | null;
}

export interface OrganizationDetailResponseDto {
  organizationId: string | null;
  resourceWriterId: string | null;
  tenant_id: string;
  name: string;
  alternateName: string | null;
  email: string | null;
  website: string | null;
  taxStatus: string | null;
  tax_status: string | null;
  legalStatus: string | null;
  parentOrganizationId: string | null;
  translations: TranslationDto[];
  phones: PhoneDto[];
  contacts: ContactDto[];
  locations: LocationDto[];
  /** HSDS services. Use SERVICE_AT_LOCATIONS[].ID with POST /resource/batch for service-at-location detail. */
  services: ServiceDto[];
  programs?: object[];
  funding?: object[];
  organizationIdentifiers?: object[];
}

export interface StateRegionDto {
  /** @example "place:5370000" */
  id: string;
  type: "county" | "place";
  /** @example "Tacoma" */
  name: string;
  /** @example "WA" */
  state: string;
  /**
   * Places only: the globally unique canonical slug.
   * @example "tacoma-wa"
   */
  slug?: string;
  /**
   * Places only. Known values include city, town, cdp and unknown (derived from the Census classification) and community; more may be added. `community` is a named community from USGS GNIS with a boundaries.io polygon; the polygon is not a legal limit (closer to a postal area).
   * @example "city"
   */
  place_type?: string;
  /**
   * Places only: the county that contains the place's centroid; null when none does.
   * @example "county:53053"
   */
  county_id?: string | null;
}

export interface StateRegionsResponseDto {
  /** Every listed Region of the state, sorted by name. */
  items: StateRegionDto[];
}

export interface RegionAttributionDto {
  text: string;
  url?: string;
}

export interface RegionDetailDto {
  /** @example "county:29095" */
  id: string;
  type: "state" | "county" | "place" | "zip";
  /** @example "Jackson County, MO" */
  name: string;
  /**
   * Postal code of the state.
   * @example "MO"
   */
  state: string;
  /** A representative point, e.g. to bias an address search. */
  centroid?: LatLngDto;
  /** Counties and Census Places only. */
  fips?: string;
  /** ZIPs only. */
  zip?: string;
  /** GeoJSON geometry (Polygon or MultiPolygon). */
  geometry: Record<string, any>;
  /**
   * Miles the outline was grown by, as asked with `distance`. Absent without `distance` or with 0.
   * @example 10
   */
  distance?: number;
  /** With `distance` > 0: the outline grown by that many miles (GeoJSON Polygon or MultiPolygon), the shape `GET /search?region=&distance=` matches locations in. Simplified; it may reach a little past `distance`, never short of it. `null` when it could not be built (the search then uses the outline only). */
  reach_geometry?: Record<string, any> | null;
  /** Present when the source licence requires it; show it. */
  attribution?: RegionAttributionDto;
}

export interface AnalyticsWebsiteName {
  /**
   * Umami website ID
   * @example "abc-123"
   */
  id: string;
  /**
   * Human-readable website name from Umami
   * @example "My Resource Directory"
   */
  name: string;
}

export interface AnalyticsInfoResponse {
  /**
   * Root Umami website ID for this tenant
   * @example "abc-123"
   */
  rootWebsiteId: string;
  /**
   * Additional website IDs associated with this tenant
   * @example ["def-456","ghi-789"]
   */
  additionalWebsiteIds: string[];
  /** Website IDs with display names for the website picker */
  websites: AnalyticsWebsiteName[];
}

export interface StatsResponse {
  /**
   * Number of bounces
   * @example 100
   */
  bounces: number;
  /**
   * Number of pageviews
   * @example 1000
   */
  pageviews: number;
  /**
   * Total time spent on site in seconds
   * @example 3600
   */
  totaltime: number;
  /**
   * Number of unique visitors
   * @example 200
   */
  visitors: number;
  /**
   * Number of visits
   * @example 250
   */
  visits: number;
  /** Comparison stats for the previous period */
  comparison: object;
}

export interface PageviewsResponse {
  /**
   * Date of the pageviews
   * @example "2025-01-01"
   */
  date: string;
  /**
   * Number of page views on this date
   * @example 320
   */
  hits: number;
}

export interface AnalyticsMetricsResponse {
  /**
   * Total number of search queries performed
   * @example 500
   */
  searches: number;
  /**
   * Total number of resource detail views
   * @example 300
   */
  resourceViews: number;
  /**
   * Number of searches that returned zero results
   * @example 45
   */
  zeroResults: number;
  /**
   * Number of times directions were requested
   * @example 80
   */
  directions: number;
  /**
   * Number of phone call interactions initiated
   * @example 60
   */
  phoneCalls: number;
  /**
   * Number of website link clicks from resource listings
   * @example 120
   */
  websiteClicks: number;
  /**
   * Number of SMS interactions initiated
   * @example 0
   */
  smsClicks: number;
  /**
   * Number of searches performed via the embedded widget
   * @example 150
   */
  widgetSearches: number;
  /**
   * Number of callout/banner link clicks
   * @example 35
   */
  calloutClicks: number;
  /**
   * Number of times users switched language
   * @example 12
   */
  languageSwitches: number;
  /**
   * Number of times a resource was viewed via an event
   * @example 30
   */
  resourceViewed: number;
  /**
   * Number of safe exit link clicks
   * @example 25
   */
  safeExitClicks: number;
  /**
   * Number of favorites added to a list
   * @example 40
   */
  favoriteAddToList: number;
  /**
   * Number of highlight clicks
   * @example 15
   */
  highlightClicks: number;
  /**
   * Number of alert clicks
   * @example 10
   */
  alertClicks: number;
}

export interface ResourceMetricsResponse {
  /**
   * Display name of the resource
   * @example "Food Bank"
   */
  title: string;
  /**
   * Number of views for this resource
   * @example 142
   */
  views: number;
}

export interface SearchHits {
  /**
   * Search query string
   * @example "example search query"
   */
  query: string;
  /**
   * Number of matching search events for the query
   * @example 42
   */
  hits: number;
}

export interface SearchesResponse {
  /** Query labels and counts for text search events */
  text: SearchHits[];
  /** Query labels and counts for taxonomy search events */
  taxonomy: SearchHits[];
  /** Query labels and counts for hybrid search events */
  hybrid: SearchHits[];
}

export interface ZeroResultQueriesResponse {
  /**
   * Search query string that returned zero results
   * @example "free wifi"
   */
  query: string;
  /**
   * Number of times this query returned zero results
   * @example 28
   */
  hits: number;
}

export interface LanguageSwitchesResponse {
  /**
   * Destination language code the user switched to
   * @example "fr"
   */
  language: string;
  /**
   * Number of times users switched to this language
   * @example 45
   */
  count: number;
}

export interface ResourceByEntryResponse {
  /**
   * Entry page path from which the resource was viewed
   * @example "/search?query_label=food"
   */
  entry: string;
  /**
   * Number of resource views originating from this entry page
   * @example 73
   */
  count: number;
}

export interface SessionsResponse {
  /**
   * Session UUID
   * @example "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
   */
  id: string;
  /**
   * Website UUID the session belongs to
   * @example "def-456"
   */
  websiteId: string;
  /**
   * Hostname of the website
   * @example "example.com"
   */
  hostname: string;
  /**
   * Browser used during the session
   * @example "Chrome"
   */
  browser: string;
  /**
   * Operating system of the visitor
   * @example "Windows"
   */
  os: string;
  /**
   * Device type (desktop, mobile, tablet)
   * @example "desktop"
   */
  device: string;
  /**
   * Screen resolution of the visitor
   * @example "1920x1080"
   */
  screen: string;
  /**
   * Browser language of the visitor
   * @example "en-US"
   */
  language: string;
  /**
   * Country code of the visitor
   * @example "US"
   */
  country: string;
  /**
   * Region/state of the visitor
   * @example "California"
   */
  region: string;
  /**
   * City of the visitor
   * @example "San Francisco"
   */
  city: string;
  /**
   * ISO-8601 timestamp of the first visit
   * @example "2025-01-01T00:00:00Z"
   */
  firstAt: string;
  /**
   * ISO-8601 timestamp of the last visit
   * @example "2025-01-31T23:59:59Z"
   */
  lastAt: string;
  /**
   * Number of visits in this session
   * @example 5
   */
  visits: number;
  /**
   * Number of page views in this session
   * @example 12
   */
  views: number;
  /**
   * ISO-8601 timestamp when the session was created
   * @example "2025-01-01T00:00:00Z"
   */
  createdAt: string;
}

export interface PaginatedSessionsResponse {
  /**
   * Current page number
   * @example 1
   */
  page: number;
  /**
   * Number of sessions per page
   * @example 100
   */
  limit: number;
  /**
   * Total number of sessions returned on this page
   * @example 42
   */
  count: number;
  /** List of sessions for the requested page */
  data: SessionsResponse[];
}

export interface SearchEventExportRow {
  /**
   * ISO-8601 timestamp of the search event
   * @example "2025-01-15T14:23:45.000Z"
   */
  timestamp: string;
  /**
   * Anonymized, unique identifier for the browsing session in which the search was performed. Derived by one-way hashing a client-generated anonymous identifier; contains no personally identifiable information.
   * @example "b7e1d4a9c2f8036e5b1a9d0c"
   */
  sessionId: string | null;
  /**
   * User search query string
   * @example "homeless shelter"
   */
  queryLabel: string;
  /**
   * Search type: text, taxonomy, or hybrid
   * @example "text"
   */
  queryType: "text" | "taxonomy" | "hybrid";
  /**
   * Search ZIP/postal code from event metadata; older events are reverse-geocoded.
   * @example "94102"
   */
  searchZipCode: string | null;
  /**
   * Search city from event metadata; older events are reverse-geocoded.
   * @example "San Francisco"
   */
  searchCity: string | null;
  /**
   * Search county/district from event metadata or reverse geocoding
   * @example "Cook County"
   */
  searchCounty: string | null;
  /**
   * Search latitude coordinate
   * @example 37.7749
   */
  searchLatitude: number | null;
  /**
   * Search longitude coordinate
   * @example -122.5678
   */
  searchLongitude: number | null;
  /**
   * User ZIP/postal code from event metadata; older events are reverse-geocoded.
   * @example "94102"
   */
  userZipCode: string | null;
  /**
   * User city from event metadata; older events are reverse-geocoded.
   * @example "San Francisco"
   */
  userCity: string | null;
  /**
   * User county/district from event metadata or reverse geocoding
   * @example "Cook County"
   */
  userCounty: string | null;
  /**
   * User latitude coordinate
   * @example 37.7749
   */
  userLatitude: number | null;
  /**
   * User longitude coordinate
   * @example -122.5678
   */
  userLongitude: number | null;
  /**
   * Referral source (from utm_source event property)
   * @example "google"
   */
  referralSource: string | null;
}

export interface ExportSearchDataResponse {
  /** Array of search event export rows */
  data: SearchEventExportRow[];
  /**
   * Total number of exported rows
   * @example 1523
   */
  totalCount: number;
}

export interface HeatmapPointResponse {
  /**
   * Longitude coordinate
   * @example -122.41942
   */
  lng: number;
  /**
   * Latitude coordinate
   * @example 37.77493
   */
  lat: number;
  /**
   * Aggregate Umami visits at this location
   * @example 15
   */
  weight: number;
}

export interface AreaMetricsRow {
  /**
   * Area identifier (ZIP code or county name)
   * @example "55101"
   */
  area: string;
  /**
   * Total number of searches in this area
   * @example 50
   */
  totalSearches: number;
  /**
   * Number of searches that returned zero results in this area
   * @example 5
   */
  zeroSearches: number;
  /**
   * Ratio of zero-result searches to total searches
   * @example 0.1
   */
  zeroRate: number;
}

export interface AreaSearchesResponse {
  /** Metrics grouped by ZIP code */
  zipCodeRows: AreaMetricsRow[];
  /** Metrics grouped by county */
  countyRows: AreaMetricsRow[];
}

export interface EventValuesResponse {
  /**
   * Distinct property value
   * @example "homeless shelter"
   */
  value: string;
  /**
   * Total occurrences of this value
   * @example 42
   */
  total: number;
}

export interface EventCatalogEntryResponse {
  /**
   * Umami event name
   * @example "search_zero_results"
   */
  eventName: string;
  /**
   * Available property names for this event
   * @example ["query","queryLabel","userCoordinates"]
   */
  properties: string[];
}

export interface BlockedTrafficClassificationTotalDto {
  /** @example "nefarious" */
  classification: "seo" | "nefarious" | "unknown";
  /**
   * Requests that got a 403.
   * @example 1200
   */
  blocked: number;
  /**
   * Requests detected on an observe-only host and served.
   * @example 0
   */
  notEnforced: number;
}

export interface BlockedTrafficHourlyBucketDto {
  /**
   * Start of the UTC hour.
   * @example "2026-10-21T14:00:00.000Z"
   */
  hour: string;
  /** @example "seo" */
  classification: "seo" | "nefarious" | "unknown";
  /** @example true */
  enforced: boolean;
  /** @example 17 */
  count: number;
}

export interface BlockedTrafficResponse {
  /**
   * Requests that got a 403 in the range.
   * @example 1500
   */
  blocked: number;
  /**
   * Requests detected on an observe-only host in the range; served, so not blocked.
   * @example 0
   */
  notEnforced: number;
  /** Totals per classification; always one entry for each. */
  byClassification: BlockedTrafficClassificationTotalDto[];
  /** Non-empty hourly buckets in the range, oldest first. Only when requested with `hourly=true`. */
  hourly?: BlockedTrafficHourlyBucketDto[];
}

export interface CrawlerTrafficCountsDto {
  /**
   * 403 from bot protection.
   * @example 120
   */
  blocked: number;
  /**
   * Denied on an observe-only host; the page was served.
   * @example 40
   */
  logged: number;
  /**
   * 403 from Arcjet's per-IP rate limit.
   * @example 5
   */
  ipRateLimited: number;
  /**
   * 429 from the per-minute limit, the tenant's or a named bot's (Redis, across instances).
   * @example 3
   */
  rateLimited: number;
  /**
   * 429 from the per-instance concurrency limit (in memory).
   * @example 2
   */
  busy: number;
  /**
   * Allowed crawlers, served.
   * @example 900
   */
  allowed: number;
  /**
   * Sum of all outcomes.
   * @example 1065
   */
  total: number;
}

export interface CrawlerTrafficByCrawlerDto {
  /**
   * 403 from bot protection.
   * @example 120
   */
  blocked: number;
  /**
   * Denied on an observe-only host; the page was served.
   * @example 40
   */
  logged: number;
  /**
   * 403 from Arcjet's per-IP rate limit.
   * @example 5
   */
  ipRateLimited: number;
  /**
   * 429 from the per-minute limit, the tenant's or a named bot's (Redis, across instances).
   * @example 3
   */
  rateLimited: number;
  /**
   * 429 from the per-instance concurrency limit (in memory).
   * @example 2
   */
  busy: number;
  /**
   * Allowed crawlers, served.
   * @example 900
   */
  allowed: number;
  /**
   * Sum of all outcomes.
   * @example 1065
   */
  total: number;
  /**
   * Arcjet bot name; empty for requests with no identified crawler. For busy and rate_limited it is the bot the User-Agent names.
   * @example "AHREFS_CRAWLER"
   */
  crawler: string;
  /** @example "seo" */
  classification: "seo" | "nefarious" | "unknown";
}

export interface CrawlerTrafficSeriesPointDto {
  /**
   * 403 from bot protection.
   * @example 120
   */
  blocked: number;
  /**
   * Denied on an observe-only host; the page was served.
   * @example 40
   */
  logged: number;
  /**
   * 403 from Arcjet's per-IP rate limit.
   * @example 5
   */
  ipRateLimited: number;
  /**
   * 429 from the per-minute limit, the tenant's or a named bot's (Redis, across instances).
   * @example 3
   */
  rateLimited: number;
  /**
   * 429 from the per-instance concurrency limit (in memory).
   * @example 2
   */
  busy: number;
  /**
   * Allowed crawlers, served.
   * @example 900
   */
  allowed: number;
  /**
   * Sum of all outcomes.
   * @example 1065
   */
  total: number;
  /**
   * Start of the UTC hour or day.
   * @example "2026-11-17T14:00:00.000Z"
   */
  bucket: string;
}

export interface CrawlerTrafficResponse {
  /** @example "day" */
  granularity: "hour" | "day";
  totals: CrawlerTrafficCountsDto;
  /** Per crawler and classification, largest total first (top 100). */
  byCrawler: CrawlerTrafficByCrawlerDto[];
  /** Non-empty hour or day buckets in the range, oldest first. */
  series: CrawlerTrafficSeriesPointDto[];
}

export interface EventPayloadDto {
  /**
   * Event name (1-255 characters)
   * @example "resource_viewed"
   */
  name: string;
  /**
   * Additional event data (key-value pairs)
   * @example {"resourceId":"123","resourceType":"library"}
   */
  data?: object;
  /**
   * ISO-8601 timestamp
   * @example "2024-06-26T15:00:00.000Z"
   */
  timestamp: string;
}

export interface SendEventDto {
  /**
   * Umami website ID (UUID v4)
   * @example "550e8400-e29b-41d4-a716-446655440000"
   */
  websiteId: string;
  /** Event payload */
  payload: EventPayloadDto;
}

export interface SendEventResponseDto {
  /**
   * Whether the event was sent successfully
   * @example true
   */
  success: boolean;
}

export interface SendBatchDto {
  /** Array of events to send (max 100) */
  events: SendEventDto[];
}

export interface SendBatchResponseDto {
  /**
   * Whether all events were sent successfully
   * @example true
   */
  success: boolean;
  /**
   * Number of events processed
   * @example 10
   */
  processed: number;
  /**
   * Number of events that failed
   * @example 0
   */
  errors: number;
  /**
   * Details of failed events
   * @example []
   */
  details: {
    index?: number;
    error?: string;
  }[];
}

export interface BlockedTrafficBucketDto {
  /**
   * Start of the UTC hour the denials fall in (minutes, seconds and milliseconds must be zero). At most 7 days old and not in the future.
   * @example "2026-10-22T14:00:00.000Z"
   */
  hour: string;
  /**
   * Classification from Norse `classifyBlockedTraffic`.
   * @example "nefarious"
   */
  classification: "seo" | "nefarious" | "unknown";
  /**
   * true: the request got a 403. false: observe-only host, the request was detected but served.
   * @example true
   */
  enforced: boolean;
  /**
   * Denials to add to the bucket.
   * @min 1
   * @max 10000000
   * @example 42
   */
  count: number;
}

export interface RecordBlockedTrafficDto {
  /** Per-bucket deltas for the tenant in x-tenant-id (max 500). */
  buckets: BlockedTrafficBucketDto[];
}

export interface RecordBlockedTrafficResponseDto {
  /**
   * Denials added across all buckets.
   * @example 42
   */
  recorded: number;
}

export interface CrawlerTrafficBucketDto {
  /**
   * Start of the UTC hour the requests fall in (minutes, seconds and milliseconds must be zero). At most 7 days old and not in the future.
   * @example "2026-11-17T14:00:00.000Z"
   */
  hour: string;
  /**
   * Arcjet bot name, e.g. `AHREFS_CRAWLER`. Empty when no crawler was identified. For a load-limit 429 (busy, rate_limited) it is the bot the User-Agent names, unverified.
   * @maxLength 64
   * @example "AHREFS_CRAWLER"
   */
  crawler: string;
  /**
   * blocked: 403 from bot protection. logged: denied on an observe-only host, served. ip_rate_limited: 403 from the per-IP rate limit. rate_limited: 429 from the per-minute limit (tenant or bot, Redis). busy: 429 from the per-instance concurrency limit. allowed: an allowed crawler, served.
   * @example "blocked"
   */
  outcome:
    | "blocked"
    | "logged"
    | "ip_rate_limited"
    | "rate_limited"
    | "busy"
    | "allowed";
  /**
   * Classification from Norse `classifyBlockedTraffic`.
   * @example "seo"
   */
  classification: "seo" | "nefarious" | "unknown";
  /**
   * Requests to add to the bucket.
   * @min 1
   * @max 10000000
   * @example 42
   */
  count: number;
}

export interface RecordCrawlerTrafficDto {
  /** Per-bucket deltas for the tenant in x-tenant-id (max 1000). */
  buckets: CrawlerTrafficBucketDto[];
}

export interface RecordCrawlerTrafficResponseDto {
  /**
   * Requests added across all buckets.
   * @example 42
   */
  recorded: number;
}

export interface ScorecardNeedResponseDto {
  /** @example {"FO-200":0.9,"EM-100":0.1} */
  weights: Record<string, number>;
  /** @example "FO-200" */
  top_category_code: string | null;
  /** @example 0.9 */
  top_weight: number | null;
  /** @example ["FO-200","EM-100"] */
  need_categories_present: string[];
}

export interface TaxonomyScorecardPayloadResponseDto {
  need: ScorecardNeedResponseDto;
  /** @example null */
  target_population?: object | null;
  /** @example null */
  urgency?: object | null;
}

export interface TaxonomySourceResponseDto {
  /** @example "default" */
  owner: string;
  /** @example null */
  customization_version: string | null;
  /** @example true */
  isProduction: boolean;
  /** @example "2026-06-05T12:00:00.000Z" */
  published_at: string;
}

export interface VersionMetadataResponseDto {
  /** @example 3 */
  next_version: number;
  /** @example 2 */
  active_version: number | null;
  /** @example "update" */
  last_action: "update" | "enable";
}

export interface TaxonomyScorecardResponseDto {
  /** @example "BD::default" */
  _id: string;
  /** @example "BD" */
  hsis_code: string;
  /** @example "Food" */
  hsis_name: string;
  /** @example null */
  scorecard_version: string | null;
  /** @example null */
  taxonomy_version: string | null;
  scorecard: TaxonomyScorecardPayloadResponseDto;
  /** @example ["need"] */
  components_available: string[];
  source: TaxonomySourceResponseDto;
  /** @example {"0":{"version_id":"0","scorecard":{"need":{"weights":{"FO-200":0.9},"top_category_code":"FO-200","top_weight":0.9,"need_categories_present":["FO-200"]},"target_population":null,"urgency":null},"source":{"owner":"tenant-1","customization_version":null,"isProduction":true,"published_at":"2026-06-05T12:00:00.000Z"},"created_at":"2026-06-05T12:00:00.000Z"}} */
  versions: Record<string, ScorecardVersionEntryResponseDto>;
  version_metadata: VersionMetadataResponseDto;
  /** @example "admin@payload.local" */
  updated_by_email?: string | null;
  /** @example "2026-06-05T12:00:00.000Z" */
  updated_at: string;
}

export interface ScorecardVersionEntryResponseDto {
  /** @example "0" */
  version_id: string;
  scorecard: TaxonomyScorecardPayloadResponseDto;
  source: TaxonomySourceResponseDto;
  /** @example "2026-06-05T12:00:00.000Z" */
  created_at: string;
  /** @example "admin@payload.local" */
  created_by_email?: string | null;
}

export interface ScorecardTaxonomyItemDto {
  /** @example "BD-4000.300" */
  code: string;
  /** @example "Food Pantries" */
  name: string;
}

export interface SearchScorecardTaxonomiesResponseDto {
  /** @example 2112 */
  total: number;
  /** @example 1 */
  page: number;
  /** @example 10 */
  limit: number;
  items: ScorecardTaxonomyItemDto[];
}

export interface UpdateTaxonomyScorecardDto {
  /**
   * Need score weights to set as active configuration
   * @example {"FO-200":0.9,"EM-100":0.1}
   */
  weights: Record<string, number>;
  /**
   * When true, apply the same weights to selected taxonomy and all structural descendants based on taxonomy hierarchy levels
   * @default false
   */
  include_children?: boolean;
  /**
   * When true, apply the same weights to direct siblings that share the same structural parent and level
   * @default false
   */
  include_siblings?: boolean;
  /**
   * Updater email for published saves. Ignored for draft saves.
   * @example "admin@payload.local"
   */
  updated_by_email?: string | null;
}

export interface UpdateTaxonomyScorecardResponseDto {
  /** @example "bad518d2-c4f3-4e41-9692-17b48f2f384e" */
  tenant_id: string;
  /** @example ["BD","BD-100.2000"] */
  affected_codes: string[];
  /**
   * Taxonomies that would be impacted if a draft version is enabled
   * @example ["BD","BD-100.2000"]
   */
  potentially_affected_codes?: string[];
  /** @example 2 */
  new_version_count: number;
}

export interface EnableTaxonomyScorecardDto {
  /**
   * Version identifier to enable
   * @min 0
   * @example 2
   */
  version_id: number;
}

export interface SearchQueryApiDto {
  /**
   * Search query expression. Can be plain text, string array, or nested AND/OR object payload.
   * @example "housing"
   */
  query?: string | string[] | Record<string, any>;
  /** @default "text" */
  query_type?: "text" | "taxonomy" | "more_like_this" | "hybrid";
  /**
   * Result offset must stay within Elasticsearch max_result_window: page * limit may not exceed 10000 (defaults to limit 25 when omitted).
   * @min 1
   * @default 1
   */
  page?: number;
  /**
   * Comma-delimited longitude,latitude
   * @example "-120.740135,47.751076"
   */
  coords?: string;
  /**
   * Search an area instead of a point: one or more Region ids (comma list, up to 20), e.g. `county:53077` or `county:53077,county:53033` — `state:XX`, `county:<5-digit FIPS>`, `place:<7-digit Census GEOID>`, `place:gnis:<8-digit GNIS feature id>` or `zip:<5 digits>`. A resource is returned when its service_area overlaps any of them or its location is inside one; with `distance`, also when its location is within `distance` miles of one (see `radius_match`). Takes precedence over `coords`: `geo_type` is ignored, and `coords`, if sent, only sets the origin for `sort=distance`. Unknown ids are a 400. Ids come from `GET /geocoding/forward` (`region_id`). See docs/area-search.md.
   * @example "county:53077"
   */
  region?: string;
  /**
   * Deprecated and ignored; the response carries `Deprecation: true`. An area search lists resources whose service_area overlaps the area or whose location is inside it. Use `distance` and `radius_match` to reach past it.
   * @deprecated
   */
  area_match?: "located" | "located_or_serving" | "serving";
  /** Only with `region` and `distance` > 0: what the radius reaches. `located`: resources whose location is within `distance` miles of the area. `serving`: resources whose service_area reaches within `distance` miles of it. Absent: the tenant default from the CMS, else `located`. */
  radius_match?: "located" | "serving";
  /** Only with `region`. Which resources with neither a location nor a service_area, which cannot be placed in any area, are also returned in every area search: `none`, `virtual` (only virtual services) or `all`. Absent: the tenant default from the CMS, else `virtual`. */
  unlocated?: "none" | "virtual" | "all";
  /** @example {"county":"King","language":["en","es"]} */
  filters?: Record<string, any>;
  /**
   * HSIS taxonomy scope as comma-delimited string or array
   * @example "BM-1400,BM-1700"
   */
  taxonomy?: string | string[];
  /** Scope results to resources belonging to a single organization, by its stable organization id (the `organization_id` returned by /suggestion and /organization). Composes with any query_type and with filters. */
  organization_id?: string;
  /**
   * Radius in miles. With `coords`: resources within this distance of the point. With `region`: miles past the area's outline (0–100, 0 = the area only); the area grown by this many miles is in `GET /regions/:id?distance=`. Otherwise ignored.
   * @min 0
   * @default 0
   */
  distance?: number;
  /** @min 0 */
  age?: number;
  /**
   * @min 25
   * @max 300
   * @default 25
   */
  limit?: number;
  geo_type?: "boundary" | "proximity";
  /** @default "relevance" */
  sort?: "relevance" | "distance" | "name" | "organization";
}

export interface SearchBodyApiDto {
  /** GeoJSON geometry payload for POST /search */
  geometry?: Record<string, any>;
}

export interface PrintableDirectorySourceQueryDto {
  /** @example "Housing Search Block" */
  title?: string;
  /**
   * Serialized search query parameters aligned with /search API query contract
   * @example {"query":"housing","query_type":"text","page":1,"limit":25}
   */
  params: SearchQueryApiDto;
  /**
   * Optional serialized /search POST body
   * @example {"geometry":{"type":"Point","coordinates":[-120.7,47.7]}}
   */
  body?: SearchBodyApiDto;
}

export interface CreatePrintableDirectorySourceDto {
  type: "query" | "favorites_list" | "resource_ids";
  query?: PrintableDirectorySourceQueryDto;
  /** @example "favorites-list-id" */
  favoritesListId?: string;
  /** @example ["resource-a","resource-b"] */
  resourceIds?: string[];
}

export interface UpdatePrintableDirectorySourceDto {
  type?: "query" | "favorites_list" | "resource_ids";
  query?: PrintableDirectorySourceQueryDto;
  /** @example "favorites-list-id" */
  favoritesListId?: string;
  /** @example ["resource-a","resource-b"] */
  resourceIds?: string[];
}

export interface PrintableDirectoryLocalizedTextResponseDto {
  /** @example {"en":"Default copy","es":"Texto predeterminado"} */
  values: Record<string, string>;
  /**
   * Locales whose values were machine-translated and are safe to overwrite with an automatic re-translation. Locales with values but not in this list are treated as human-edited and protected.
   * @example ["es"]
   */
  autoTranslatedLocales: string[];
}

export interface PrintableDirectoryCoverResponseDto {
  titleLocalized: PrintableDirectoryLocalizedTextResponseDto;
  descriptionLocalized: PrintableDirectoryLocalizedTextResponseDto;
  primaryColor?: string | null;
  /** @example "default" */
  layoutType: "default";
  coverImageUrlFront?: string | null;
  coverImageUrlBack?: string | null;
}

export interface PrintableDirectoryHeaderFooterResponseDto {
  /** @example ["text","logo","domain","date"] */
  layout: ("text" | "logo" | "domain" | "date")[];
  textLocalized?: PrintableDirectoryLocalizedTextResponseDto;
}

export interface PrintableDirectoryCoordsDto {
  /**
   * @min -90
   * @max 90
   * @example 47.6062
   */
  latitude?: number;
  /**
   * @min -180
   * @max 180
   * @example -122.3321
   */
  longitude?: number;
}

export interface PrintableDirectoryDefaultQueryConfigDto {
  /**
   * @maxLength 200
   * @example "Seattle, WA"
   */
  locationName?: string | null;
  /** @example {"latitude":47.6062,"longitude":-122.3321} */
  coords?: PrintableDirectoryCoordsDto | null;
  /**
   * @min 0
   * @max 1000
   * @example 25
   */
  radius?: number | null;
  /**
   * Region the directory is scoped to (`region` on GET /search), for an area default location such as a county or city. When set, query sources without their own location search this Region, and `radius` is miles past its outline (at most 100; null searches the Region only); `coords` is then only the origin for distance sort. See docs/area-search.md.
   * @example "county:53077"
   */
  regionId?: string | null;
  /**
   * Deprecated and ignored (sending it adds a `Deprecation: true` response header); kept so older clients still validate. Area searches list resources serving or located in the Region.
   * @deprecated
   */
  areaMatch?: "located" | "located_or_serving" | "serving" | null;
}

export interface PrintableDirectorySourceQueryResponseDto {
  title?: string | null;
  /**
   * Serialized /search query parameters. Common keys include query_type, query, page, limit, filters, coords, distance, age, geo_type, taxonomy, and sort.
   * @example {"query_type":"text","query":"housing","page":1,"limit":25,"coords":"-120.740135,47.751076","sort":"relevance"}
   */
  params: SearchQueryApiDto;
  /**
   * Optional serialized /search POST body. Used when query resolution requires geometry payload (for example polygon/bounding-box intersection or other GeoJSON-based filters).
   * @example {"geometry":{"type":"Polygon","coordinates":[[[-120.9,47.6],[-120.6,47.6],[-120.6,47.8],[-120.9,47.8],[-120.9,47.6]]]}}
   */
  body?: SearchBodyApiDto | null;
}

export interface PrintableDirectorySourceSummaryResponseDto {
  id: string;
  name: string;
  count: number;
}

export interface PrintableDirectorySourceResponseDto {
  id: string;
  order: number;
  type: "query" | "favorites_list" | "resource_ids";
  query?: PrintableDirectorySourceQueryResponseDto | null;
  favoriteList?: PrintableDirectorySourceSummaryResponseDto | null;
  resources: PrintableDirectorySourceSummaryResponseDto[];
}

export interface PrintableDirectorySectionResponseDto {
  id: string;
  order: number;
  headingLocalized: PrintableDirectoryLocalizedTextResponseDto;
  descriptionLocalized: PrintableDirectoryLocalizedTextResponseDto;
  /**
   * @min 1
   * @max 1000
   */
  maxResources: number;
  sources: PrintableDirectorySourceResponseDto[];
}

export interface PrintableDirectoryResponseDto {
  id: string;
  tenantId: string;
  ownerUserId: string;
  name: string;
  /**
   * Locale code for the language the directory content was authored in. Immutable after creation.
   * @example "en"
   */
  primaryLanguage: string;
  updatedBy?: string | null;
  /** The directory's logo for the header/footer; null when the tenant's logo is used. */
  logoUrl: string | null;
  /** Access config for tenant users: private (owner read/update), shared-read (others read, only owner updates), shared-edit (others can read and update). */
  accessPolicy: "private" | "shared-read" | "shared-edit";
  /**
   * Public, tenant-unique slug used for fully public preview sharing. Null if not set.
   * @example "winter-shelter-guide"
   */
  slug?: string | null;
  cover: PrintableDirectoryCoverResponseDto;
  header: PrintableDirectoryHeaderFooterResponseDto;
  footer: PrintableDirectoryHeaderFooterResponseDto;
  defaultQueryConfig?: PrintableDirectoryDefaultQueryConfigDto | null;
  sections: PrintableDirectorySectionResponseDto[];
  /**
   * Locales the directory is offered in, primaryLanguage always included. Set via create/update `locales`. For directories created before locales were stored, derived from the locales that have content.
   * @example ["en","es"]
   */
  locales: string[];
  /** @example "2026-07-08T08:00:00.000Z" */
  createdAt: string;
  /** @example "2026-07-08T09:00:00.000Z" */
  updatedAt: string;
}

export interface PrintableDirectoryListResponseDto {
  /**
   * Total number of matching results
   * @example 40
   */
  total: number;
  /**
   * Current page number
   * @example 1
   */
  page: number;
  items: PrintableDirectoryResponseDto[];
}

export interface CreatePrintableDirectoryDto {
  /** @example "My Printable Directory" */
  name: string;
  /**
   * Locale code for the language the directory content was authored in. Required at creation and immutable after creation.
   * @example "en"
   */
  primaryLanguage: string;
  /**
   * Locale codes the directory is offered in (translated, printed and shared in). primaryLanguage is always included, even if omitted. Defaults to [primaryLanguage] at creation.
   * @example ["en","es"]
   */
  locales?: string[];
  /**
   * The directory's logo, printed wherever the header or footer layout includes `logo`. Empty to clear (the tenant's logo is used then).
   * @example "https://example.com/logo.svg"
   */
  logoUrl?: string;
  accessPolicy?: "private" | "shared-read" | "shared-edit";
  /**
   * Public, tenant-unique, URL-safe identifier used to share this directory's preview via a fully public link (`GET /printable-directories/public/:slug/preview`). Must be explicitly supplied by the client; it is never auto-generated. The slug acts as a capability token: anyone with the slug can resolve the preview, regardless of accessPolicy, so choose a non-guessable value for directories that should not be publicly discoverable.
   * @example "winter-shelter-guide"
   */
  slug?: string;
  defaultQueryConfig?: PrintableDirectoryDefaultQueryConfigDto | null;
}

export interface PrintableDirectoryLocalizedValuesDto {
  /**
   * Localized text map by locale key
   * @example {"en":"English copy","es":"Texto en español"}
   */
  values?: Record<string, string>;
  /**
   * Locales whose values in `values` were machine-translated and are safe to overwrite with an automatic re-translation. Locales with values but not in this list are treated as human-edited and protected.
   * @example ["es"]
   */
  autoTranslatedLocales?: string[];
}

export interface PrintableDirectoryCoverDto {
  /** Each value is at most 200 characters. */
  titleLocalized?: PrintableDirectoryLocalizedValuesDto;
  /** Each value is at most 2000 characters. */
  descriptionLocalized?: PrintableDirectoryLocalizedValuesDto;
  /** @example "#0f172a" */
  primaryColor?: string;
  layoutType?: "default";
  /** @example "https://example.com/cover-front.jpg" */
  coverImageUrlFront?: string;
  /** @example "https://example.com/cover-back.jpg" */
  coverImageUrlBack?: string;
}

export interface PrintableDirectoryHeaderFooterDto {
  /** Each value is at most 2000 characters. */
  textLocalized?: PrintableDirectoryLocalizedValuesDto;
  /** @example ["logo","date"] */
  layout: ("text" | "logo" | "domain" | "date")[];
}

export interface UpdatePrintableDirectoryDto {
  /** @example "My Printable Directory" */
  name?: string;
  /**
   * Locale code for the language the directory content was authored in. Required at creation and immutable after creation.
   * @example "en"
   */
  primaryLanguage?: string;
  /**
   * Locale codes the directory is offered in (translated, printed and shared in). primaryLanguage is always included, even if omitted. Defaults to [primaryLanguage] at creation.
   * @example ["en","es"]
   */
  locales?: string[];
  /**
   * The directory's logo, printed wherever the header or footer layout includes `logo`. Empty to clear (the tenant's logo is used then).
   * @example "https://example.com/logo.svg"
   */
  logoUrl?: string;
  accessPolicy?: "private" | "shared-read" | "shared-edit";
  /**
   * Public, tenant-unique, URL-safe identifier used to share this directory's preview via a fully public link (`GET /printable-directories/public/:slug/preview`). Must be explicitly supplied by the client; it is never auto-generated. The slug acts as a capability token: anyone with the slug can resolve the preview, regardless of accessPolicy, so choose a non-guessable value for directories that should not be publicly discoverable.
   * @example "winter-shelter-guide"
   */
  slug?: string;
  defaultQueryConfig?: PrintableDirectoryDefaultQueryConfigDto | null;
  cover?: PrintableDirectoryCoverDto;
  header?: PrintableDirectoryHeaderFooterDto;
  footer?: PrintableDirectoryHeaderFooterDto;
}

export interface PrintableDirectorySectionSourceDto {
  type: "query" | "favorites_list" | "resource_ids";
  query?: PrintableDirectorySourceQueryDto;
  /** @example "favorites-list-id" */
  favoritesListId?: string;
  /** @example ["resource-a","resource-b"] */
  resourceIds?: string[];
}

export interface CreatePrintableDirectorySectionDto {
  /** Each value is at most 200 characters. */
  headingLocalized: PrintableDirectoryLocalizedValuesDto;
  /** Each value is at most 2000 characters. */
  descriptionLocalized: PrintableDirectoryLocalizedValuesDto;
  /**
   * @min 1
   * @max 1000
   * @default 100
   */
  maxResources?: number;
  sources?: PrintableDirectorySectionSourceDto[];
}

export interface ReorderPrintableDirectorySectionsDto {
  /** Ordered section IDs */
  sectionIds: string[];
}

export interface UpdatePrintableDirectorySectionDto {
  /** Each value is at most 200 characters. */
  headingLocalized?: PrintableDirectoryLocalizedValuesDto;
  /** Each value is at most 2000 characters. */
  descriptionLocalized?: PrintableDirectoryLocalizedValuesDto;
  /**
   * @min 1
   * @max 1000
   * @default 100
   */
  maxResources?: number;
}

export interface ReorderPrintableDirectorySourcesDto {
  /** Ordered source IDs */
  sourceIds: string[];
}

export interface PrintableDirectoryPreviewSectionResourceDto {
  id: string;
  /**
   * Resolved printable-ready resource object from live resource data at preview time
   * @example {"_id":"00000000-0000-0000-0000-000000000000","serviceAtLocationId":"00000000-0000-0000-0000-000000000000","location":{"type":"Point","coordinates":[-106.0746,42.1485]},"addresses":[{"city":"Example","country":"United States","address_1":"543 East Connect Street","postalCode":"99032","stateProvince":"WA","rank":1,"type":"physical"}],"attribution":"Connect 211","createdAt":"2024-08-26T00:00:00","displayName":"FINANCIAL AND FOOD ASSISTANCE | EXAMPLE ORGANIZATION","displayPhoneNumber":"(555) 555-5555","email":"info@example.com","languages":["English","Spanish"],"lastAssuredDate":"2024-08-26T00:00:00","organizationName":"EXAMPLE ORGANIZATION","organizationAlternateName":"EXAMPLE ORG","phoneNumbers":[{"number":"(555) 555-5555","rank":1,"type":"voice"},{"number":"(555) 555-5555","rank":2,"type":"fax"}],"serviceArea":{"type":"Polygon","coordinates":[[[-106.0746,42.1485],[-106.0746,42.1485],[-106.0746,42.1485],[-106.0746,42.1485],[-106.0746,42.1485],[-106.0746,42.1485],[-106.0746,42.1485],[-106.0746,42.1485]]],"description":["Washington"]},"tenant_id":"00000000-0000-0000-0000-000000000000","originalId":"1234","updatedAt":"2024-08-26T00:00:00","website":"https://www.example.com/","organizationUrl":"https://www.example.org/","translation":{"displayName":"FINANCIAL AND FOOD ASSISTANCE | EXAMPLE ORGANIZATION","fees":"n/a","hours":"Monday 11:00am - 4:30pm;Tuesday 11:00am - 6:00pm;Wednesday 11:00am - 4:30pm;Thursday 11:00am - 6:00pm","locale":"en","taxonomies":[{"code":"CW-0000.0000","name":"Rental Deposit Assistance"}],"serviceName":"FINANCIAL AND FOOD ASSISTANCE","eligibilities":"Rental Assistance is limited to families and individuals.","requiredDocuments":[],"applicationProcess":"Walk-In;Call","alert":"We are currently experiencing high call volumes. Please be patient and leave a message if you are unable to reach us.","alertStartDate":"2026-09-08","serviceDescription":"Emergency financial assistance to help with:\n- Rental and utility assistance\n- Help with first month rent\n- Utility assistance \nFood Pantry including items\n- Fresh and Shelf-Stable Food\n- Personal hygiene items\n- Diapers\n- Prescriptions","organizationDescription":"We are a nonprofit community based volunteer organizations with goals to alleviate poverty and homelessness, encourage self-sufficiency, to allocate funds and resources efficiently, and to provide a \"hands-up\" to those in need.","languages":["English","Spanish"]},"facetsEn":[{"code":"Benton County","taxonomyName":"Area Served by County","termName":"Benton County"},{"code":"People with low income","taxonomyName":"Specialization","termName":"People with low income"}]}
   */
  resource: TransformedResourceOpenApiDto;
}

export interface PrintableDirectoryPreviewSectionDto {
  id: string;
  order: number;
  headingLocalized: PrintableDirectoryLocalizedTextResponseDto;
  descriptionLocalized: PrintableDirectoryLocalizedTextResponseDto;
  /**
   * @min 1
   * @max 1000
   */
  maxResources: number;
  sources: PrintableDirectorySourceResponseDto[];
  /** @example "Housing" */
  resolvedHeading: string;
  /** @example "English fallback text" */
  resolvedDescription: string;
  resources: PrintableDirectoryPreviewSectionResourceDto[];
}

export interface PrintableDirectoryPreviewResponseDto {
  id: string;
  tenantId: string;
  ownerUserId: string;
  name: string;
  /**
   * Locale code for the language the directory content was authored in. Immutable after creation.
   * @example "en"
   */
  primaryLanguage: string;
  updatedBy?: string | null;
  /** The directory's logo for the header/footer; null when the tenant's logo is used. */
  logoUrl: string | null;
  /** Access config for tenant users: private (owner read/update), shared-read (others read, only owner updates), shared-edit (others can read and update). */
  accessPolicy: "private" | "shared-read" | "shared-edit";
  /**
   * Public, tenant-unique slug used for fully public preview sharing. Null if not set.
   * @example "winter-shelter-guide"
   */
  slug?: string | null;
  cover: PrintableDirectoryCoverResponseDto;
  header: PrintableDirectoryHeaderFooterResponseDto;
  footer: PrintableDirectoryHeaderFooterResponseDto;
  defaultQueryConfig?: PrintableDirectoryDefaultQueryConfigDto | null;
  sections: PrintableDirectoryPreviewSectionDto[];
  /**
   * Locales the directory is offered in, primaryLanguage always included. Set via create/update `locales`. For directories created before locales were stored, derived from the locales that have content.
   * @example ["en","es"]
   */
  locales: string[];
  /** @example "2026-07-08T08:00:00.000Z" */
  createdAt: string;
  /** @example "2026-07-08T09:00:00.000Z" */
  updatedAt: string;
  directoryId: string;
  locale: string;
  /** @example "2026-07-08T10:00:00.000Z" */
  generatedAt: string;
}

export interface PrintableDirectoryDeliveryPrintOptionsDto {
  /**
   * One of the directory's languages.
   * @example "en"
   */
  locale: string;
  variant: "line-listing" | "summary-listing" | "full-listing";
  fontSize: "default" | "large";
  booklet: boolean;
}

export interface PrintableDirectoryDeliveryLastRunResponseDto {
  /** @example "2026-10-14" */
  date: string;
  status: "sent" | "sent_as_link" | "failed" | "skipped";
  reason: string | null;
  at: string;
}

export interface PrintableDirectoryDeliveryResponseDto {
  id: string;
  directoryId: string;
  createdByEmail: string;
  enabled: boolean;
  frequency: "weekly" | "monthly";
  weekdays: number[];
  monthDays: number[];
  print: PrintableDirectoryDeliveryPrintOptionsDto;
  recipients: string[];
  lastRun: PrintableDirectoryDeliveryLastRunResponseDto | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PrintableDirectoryDeliveryListResponseDto {
  items: PrintableDirectoryDeliveryResponseDto[];
}

export interface CreatePrintableDirectoryDeliveryDto {
  /** @default true */
  enabled?: boolean;
  frequency: "weekly" | "monthly";
  /** Days of the week, 0 (Sunday) to 6 (Saturday). Required when weekly. */
  weekdays?: number[];
  /** Days of the month, 1 to 28. Required when monthly. */
  monthDays?: number[];
  print: PrintableDirectoryDeliveryPrintOptionsDto;
  /**
   * @maxItems 100
   * @minItems 1
   */
  recipients: string[];
}

export interface UpdatePrintableDirectoryDeliveryDto {
  /** @default true */
  enabled?: boolean;
  frequency?: "weekly" | "monthly";
  /** Days of the week, 0 (Sunday) to 6 (Saturday). Required when weekly. */
  weekdays?: number[];
  /** Days of the month, 1 to 28. Required when monthly. */
  monthDays?: number[];
  print?: PrintableDirectoryDeliveryPrintOptionsDto;
  /**
   * @maxItems 100
   * @minItems 1
   */
  recipients?: string[];
}

export interface DuePrintableDirectoryDeliveryDirectoryDto {
  id: string;
  name: string;
  /** Public share slug; null when the directory has none. */
  slug: string | null;
  primaryLanguage: string;
  locales: string[];
}

export interface DuePrintableDirectoryDeliveryResponseDto {
  id: string;
  directoryId: string;
  createdByEmail: string;
  enabled: boolean;
  frequency: "weekly" | "monthly";
  weekdays: number[];
  monthDays: number[];
  print: PrintableDirectoryDeliveryPrintOptionsDto;
  recipients: string[];
  lastRun: PrintableDirectoryDeliveryLastRunResponseDto | null;
  createdAt?: string;
  updatedAt?: string;
  directory: DuePrintableDirectoryDeliveryDirectoryDto;
}

export interface DuePrintableDirectoryDeliveryListResponseDto {
  items: DuePrintableDirectoryDeliveryResponseDto[];
}

export interface ClaimPrintableDirectoryDeliveryDto {
  /** @example "2026-10-14" */
  date: string;
}

export interface ClaimPrintableDirectoryDeliveryResponseDto {
  /** False when the delivery was already claimed for this date (another run handled it). */
  claimed: boolean;
}

export interface ReportPrintableDirectoryDeliveryResultDto {
  /** @example "2026-10-14" */
  date: string;
  status: "sent" | "sent_as_link" | "failed" | "skipped";
  reason?: string | null;
}

export interface GuidePreviewCoordsDto {
  /** @example 47.2529 */
  latitude: number;
  /** @example -122.4443 */
  longitude: number;
}

export interface GuidePreviewSourceDto {
  /** @example "taxonomy" */
  queryType: "taxonomy" | "text";
  /**
   * Comma-separated taxonomy codes, or the text to search for
   * @example "BH-3800.7000"
   */
  query: string;
}

export interface GuidePreviewSectionDto {
  /**
   * The template's section id, echoed in the response
   * @example "6b1fe009b5ef9b3ccf4fa0b9"
   */
  id: string;
  /**
   * Heading in the requested locale
   * @example "Rent help"
   */
  heading: string;
  /** Description in the requested locale */
  description?: string;
  /**
   * @min 1
   * @max 100
   */
  maxResources: number;
  sources: GuidePreviewSourceDto[];
}

export interface GuidePreviewRequestDto {
  /**
   * Area to search, as a Region id. Its shape is searched with the tenant's area-match settings, as on the search page.
   * @example "county:53053"
   */
  region?: string;
  /** A point in the area: the origin for distances. Without a region, a radius search around it. */
  coords?: GuidePreviewCoordsDto;
  /**
   * Miles around coords when there is no region
   * @min 1
   * @max 200
   */
  distance?: number;
  /**
   * List a resource only in the first section, in order, that has it
   * @default true
   */
  removeDuplicates?: boolean;
  sections: GuidePreviewSectionDto[];
}

export interface GuidePreviewSectionResponseDto {
  /** The request's section id */
  id: string;
  /** @example "Rent help" */
  heading: string;
  /** @example "" */
  description: string;
  maxResources: number;
  /** At most maxResources, in search relevance order, sources in order; without resources an earlier section has when removeDuplicates is on */
  resources: PrintableDirectoryPreviewSectionResourceDto[];
}

export interface GuidePreviewResponseDto {
  /** @example "en" */
  locale: string;
  /** @example "county:53053" */
  region?: string;
  sections: GuidePreviewSectionResponseDto[];
  /** @example "2026-12-14T10:00:00.000Z" */
  generatedAt: string;
}

export interface OrganizationSummaryDto {
  ID: string | null;
  NAME: string | null;
  ALTERNATE_NAME: string | null;
  DESCRIPTION: string | null;
  EMAIL: string | null;
  WEBSITE: string | null;
  LEGAL_STATUS: string | null;
  YEAR_INCORPORATED: string | null;
  /** Source-system provider key as found. Does NOT resolve to an Organization in this model. */
  PARENT_ORGANIZATION_ID: string | null;
  TRANSLATIONS: TranslationDto[];
}

export interface WithTranslationsDto {
  ID: string | null;
  TRANSLATIONS: TranslationDto[];
}

export interface ServiceDetailResponseDto {
  serviceId: string;
  tenant_id: string;
  resourceWriterId: string | null;
  /** Tenant-scoped pointer ({tenant_id}:{ORGANIZATION_ID}), not an HSDS id. The HSDS id is organization.ID. */
  organizationId: string | null;
  originalId: string | null;
  name: string | null;
  alternateName: string | null;
  description: string | null;
  url: string | null;
  email: string | null;
  status: string | null;
  applicationProcess: string | null;
  eligibilityDescription: string | null;
  interpretationServices: string | null;
  minimumAge: number | null;
  maximumAge: number | null;
  assuredDate: string | null;
  assurerEmail: string | null;
  alert: string | null;
  accreditations: string | null;
  lastModified: string | null;
  /** The parent Organization. NULL for an orphan service; an empty object is never returned. */
  organization: OrganizationSummaryDto | null;
  /** Every Location this service is delivered at, de-duplicated by location id. */
  locations: LocationDto[];
  phones: PhoneDto[];
  contacts: WithTranslationsDto[];
  schedules: WithTranslationsDto[];
  languages: WithTranslationsDto[];
  serviceAreas: WithTranslationsDto[];
  costOptions: WithTranslationsDto[];
  funding: WithTranslationsDto[];
  requiredDocuments: WithTranslationsDto[];
  attributeTaxonomies: WithTranslationsDto[];
  /** AIRS codes as coded, for display. */
  taxonomyCodes: string[];
  /** Ancestor-expanded AIRS codes — the matching key, not coded content. */
  taxonomyPath: string[];
}

export interface OrchestrationConfigControllerGetCustomAttributesParams {
  /**
   * Optional schema name to filter custom attributes
   * @example "openreferral"
   */
  schema?: string;
}

export type OrchestrationConfigControllerGetCustomAttributesData = any;

export interface OrchestrationConfigControllerGetTenantLocalesParams {
  /**
   * Tenant ID to fetch enabled locales for
   * @example "1"
   */
  tenantId: string;
}

/** @example ["en","es","fr"] */
export type OrchestrationConfigControllerGetTenantLocalesData = string[];

export interface OrchestrationConfigControllerGetTenantFacetsParams {
  /**
   * Tenant ID to fetch facets for
   * @example "1"
   */
  tenantId: string;
}

/** @example [{"facet":"age_groups","name":"Age Groups","es":"Grupos de edad"},{"facet":"services","name":"Services","es":"Servicios"}] */
export type OrchestrationConfigControllerGetTenantFacetsData = {
  /** @example "age_groups" */
  facet?: string;
  /** @example "Age Groups" */
  name?: string;
  [key: string]: any;
}[];

export interface OrchestrationConfigControllerGetAllTenantConfigParams {
  /**
   * Tenant ID to fetch complete configuration for (locales + facets)
   * @example "1"
   */
  tenantId: string;
}

export interface OrchestrationConfigControllerGetAllTenantConfigData {
  /** @example ["en","es","fr"] */
  locales?: string[];
  /** @example [{"facet":"age_groups","name":"Age Groups","es":"Grupos de edad"}] */
  facets?: {
    facet?: string;
    name?: string;
  }[];
}

export type CmsConfigControllerClearAllCachesData = any;

export interface CmsConfigControllerClearTenantCacheParams {
  /**
   * Tenant ID to clear cache for
   * @example "tenant123"
   */
  tenantId: string;
}

export type CmsConfigControllerClearTenantCacheData = any;

export interface TenantConfigControllerGetTopicsParams {
  /**
   * Tenant ID to fetch topics configuration for
   * @example "1"
   */
  tenantId: string;
}

export type TenantConfigControllerGetTopicsData = TopicsConfigResponseDto;

export interface TenantConfigControllerGetSuggestionsParams {
  /**
   * Tenant ID to fetch suggestions configuration for
   * @example "1"
   */
  tenantId: string;
}

export type TenantConfigControllerGetSuggestionsData =
  SuggestionsConfigResponseDto;

export interface TenantConfigControllerGetAllTenantConfigParams {
  /**
   * Tenant ID to fetch complete configuration for (locales, facets, topics, suggestions, hybrid search, orchestration)
   * @example "1"
   */
  tenantId: string;
}

export type TenantConfigControllerGetAllTenantConfigData =
  AllTenantConfigResponseDto;

export interface TaxonomyControllerGetTaxonomiesParams {
  /**
   * Search query for taxonomy name or code
   * @default ""
   */
  query?: string;
  /**
   * Taxonomy code (deprecated, use query instead)
   * @deprecated
   */
  code?: string;
  /**
   * Page number for pagination
   * @default 1
   */
  page?: any;
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type TaxonomyControllerGetTaxonomiesData = TaxonomyResponseDto;

export interface TaxonomyControllerGetTaxonomyTermsByCodeParams {
  /**
   * Taxonomy code(s) to look up. Can be a single code or comma-separated codes.
   * @example "NAICS-11"
   */
  terms?: any;
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type TaxonomyControllerGetTaxonomyTermsByCodeData = any;

export interface SearchControllerGetResourcesParams {
  /**
   * Matching engine used to select results: `text` (default, lexical), `taxonomy` (HSIS code scope), `more_like_this`, and `hybrid` (lexical + semantic vector + geographic proximity). Orthogonal to `sort`, which controls result ordering.
   * @default "text"
   */
  query_type?: "text" | "taxonomy" | "more_like_this" | "hybrid";
  /**
   * Result offset must stay within Elasticsearch max_result_window: page * limit may not exceed 10000 (ES can only return the first 10000 hits), e.g. with the default limit of 25 the highest page is 400.
   * @default 1
   */
  page?: any;
  /** Comma delimited list of longitude,latitude */
  coords?: string[];
  /**
   * Search an area instead of a point: one or more Region ids (comma list, up to 20), e.g. `county:53077` or `county:53077,county:53033` — `state:XX`, `county:<5-digit FIPS>`, `place:<7-digit Census GEOID>`, `place:gnis:<8-digit GNIS feature id>` or `zip:<5 digits>`. A resource is returned when its service_area overlaps any of them or its location is inside one; with `distance`, also when its location is within `distance` miles of one (see `radius_match`). Takes precedence over `coords`: `geo_type` is ignored, and `coords`, if sent, only sets the origin for `sort=distance`. Unknown ids are a 400. Ids come from `GET /geocoding/forward` (`region_id`). See docs/area-search.md.
   * @example "county:53077"
   */
  region?: string;
  /**
   * Deprecated and ignored; the response carries `Deprecation: true`. An area search lists resources whose service_area overlaps the area or whose location is inside it. Use `distance` and `radius_match` to reach past it.
   * @deprecated
   */
  area_match?: "located" | "located_or_serving" | "serving";
  /** Only with `region` and `distance` > 0: what the radius reaches. `located`: resources whose location is within `distance` miles of the area. `serving`: resources whose service_area reaches within `distance` miles of it. Absent: the tenant default from the CMS, else `located`. */
  radius_match?: "located" | "serving";
  /** Only with `region`. Which resources with neither a location nor a service_area, which cannot be placed in any area, are also returned in every area search: `none`, `virtual` (only virtual services) or `all`. Absent: the tenant default from the CMS, else `virtual`. */
  unlocated?: "none" | "virtual" | "all";
  filters?: object;
  /** Scope results to resources belonging to a single organization, by its stable organization id (the `organization_id` returned by /suggestion and /organization). Composes with any query_type and with filters. */
  organization_id?: string;
  /** Comma-delimited HSIS taxonomy codes used as a hard scope for hybrid search (e.g. BM-1400,BM-1700) */
  taxonomy?: string | string[];
  /**
   * Radius in miles. With `coords`: resources within this distance of the point. With `region`: miles past the area's outline (0–100, 0 = the area only); the area grown by this many miles is in `GET /regions/:id?distance=`. Otherwise ignored.
   * @min 0
   * @default 0
   */
  distance?: number;
  /**
   * Searcher age used to match minimum_age/service.maximum_age
   * @min 0
   */
  age?: number;
  /**
   * @min 25
   * @max 300
   * @default 25
   */
  limit?: number;
  /** Controls how coords/distance combine with a resource's declared service_area. `distance` 0 (the default) means no radius filter. Omitted (default): a result must be within `distance` of `coords` AND have a service_area that geographically contains the exact `coords` point — both required (a result with no map point skips the distance check). `proximity`: a result with a map point must be within `distance` of `coords`, with no service_area check; a result with no map point is returned only if its service_area contains `coords`. With `distance` 0, `proximity` applies no geo filter. `boundary` (deprecated, use `region`): ignores `coords`/`distance` and instead requires a GeoJSON `geometry` in the POST body — matches any resource whose service_area intersects that shape; POST only, 400s on GET without a body. Ignored when `region` is set. */
  geo_type?: "boundary" | "proximity";
  /**
   * Presentation order of results. Independent of `query_type`: the query engine decides which resources match, `sort` decides their order. Pinned/prioritized resource handling is controlled by the tenant's `pinned_resources_mode` setting (`boost` by default; `top` hard-sorts them first; `ignore` disables them). For `hybrid` search, `boost` folds pinned/priority into the relevance score; for other query types, `ignore` removes the priority sort tier while other modes preserve it. Values: `relevance` (default — best match first; under `hybrid`, geographic proximity is folded into the relevance score), `distance` (nearest first; requires `coords`, otherwise falls back to `relevance`), `name` (alphabetical by resource name), `organization` (alphabetical by provider name). Honored for all query types, including `hybrid`.
   * @default "relevance"
   */
  sort?: "relevance" | "distance" | "name" | "organization";
  /**
   * Opt-in trimming of low-relevance results (hybrid search only; ignored for other query types). `off` (default) returns the full matched set and leaves the response document unchanged. `on` keeps results scoring at least a fraction of the top score — 0.2 of the top, tightened stepwise (up to 0.5) when more than 1,000 results would survive, and never less than the top-20 results' own scores — and **returns everything when the scores are too flat for that to remove anything meaningful** — a uniformly weak result set is reported as such rather than cut arbitrarily. The cut is computed on semantic and lexical relevance only: proximity still filters and ranks, but never decides what is irrelevant, since how far someone will travel is their own choice and not a property of the resource. It is applied as a membership filter rather than a score threshold, so `sort` still orders whatever survives — cut by relevance, then sort by distance, name or organization. When a cutoff applies, `hits.total` reports the kept count and the pre-cutoff total is preserved in `relevance_cutoff.matched_before_cutoff`. A `relevance_cutoff` object is added to the response whenever this param is `on`.
   * @default "off"
   */
  relevance_cutoff?: "off" | "on";
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type SearchControllerGetResourcesData = SearchResponseDto;

export interface SearchControllerGetResourcesPostPayload {
  /** GeoJSON geometry */
  geometry?: object;
}

export interface SearchControllerGetResourcesPostParams {
  /**
   * Matching engine used to select results: `text` (default, lexical), `taxonomy` (HSIS code scope), `more_like_this`, and `hybrid` (lexical + semantic vector + geographic proximity). Orthogonal to `sort`, which controls result ordering.
   * @default "text"
   */
  query_type?: "text" | "taxonomy" | "more_like_this" | "hybrid";
  /**
   * Result offset must stay within Elasticsearch max_result_window: page * limit may not exceed 10000 (ES can only return the first 10000 hits), e.g. with the default limit of 25 the highest page is 400.
   * @default 1
   */
  page?: any;
  /** Comma delimited list of longitude,latitude */
  coords?: string[];
  /**
   * Search an area instead of a point: one or more Region ids (comma list, up to 20), e.g. `county:53077` or `county:53077,county:53033` — `state:XX`, `county:<5-digit FIPS>`, `place:<7-digit Census GEOID>`, `place:gnis:<8-digit GNIS feature id>` or `zip:<5 digits>`. A resource is returned when its service_area overlaps any of them or its location is inside one; with `distance`, also when its location is within `distance` miles of one (see `radius_match`). Takes precedence over `coords`: `geo_type` is ignored, and `coords`, if sent, only sets the origin for `sort=distance`. Unknown ids are a 400. Ids come from `GET /geocoding/forward` (`region_id`). See docs/area-search.md.
   * @example "county:53077"
   */
  region?: string;
  /**
   * Deprecated and ignored; the response carries `Deprecation: true`. An area search lists resources whose service_area overlaps the area or whose location is inside it. Use `distance` and `radius_match` to reach past it.
   * @deprecated
   */
  area_match?: "located" | "located_or_serving" | "serving";
  /** Only with `region` and `distance` > 0: what the radius reaches. `located`: resources whose location is within `distance` miles of the area. `serving`: resources whose service_area reaches within `distance` miles of it. Absent: the tenant default from the CMS, else `located`. */
  radius_match?: "located" | "serving";
  /** Only with `region`. Which resources with neither a location nor a service_area, which cannot be placed in any area, are also returned in every area search: `none`, `virtual` (only virtual services) or `all`. Absent: the tenant default from the CMS, else `virtual`. */
  unlocated?: "none" | "virtual" | "all";
  filters?: object;
  /** Scope results to resources belonging to a single organization, by its stable organization id (the `organization_id` returned by /suggestion and /organization). Composes with any query_type and with filters. */
  organization_id?: string;
  /** Comma-delimited HSIS taxonomy codes used as a hard scope for hybrid search (e.g. BM-1400,BM-1700) */
  taxonomy?: string | string[];
  /**
   * Radius in miles. Only takes effect when `coords` is also set.
   * @min 0
   * @default 0
   */
  distance?: number;
  /**
   * Searcher age used to match minimum_age/maximum_age
   * @min 0
   */
  age?: number;
  /**
   * @min 25
   * @max 300
   * @default 25
   */
  limit?: number;
  /** Controls how coords/distance combine with a resource's declared service_area. `distance` 0 (the default) means no radius filter. Omitted (default): a result must be within `distance` of `coords` AND have a service_area that geographically contains the exact `coords` point — both required (a result with no map point skips the distance check). `proximity`: a result with a map point must be within `distance` of `coords`, with no service_area check; a result with no map point is returned only if its service_area contains `coords`. With `distance` 0, `proximity` applies no geo filter. `boundary`: ignores `coords`/`distance` and instead requires a GeoJSON `geometry` in the POST body — matches any resource whose service_area intersects that shape. */
  geo_type?: "boundary" | "proximity";
  /**
   * Presentation order of results. Independent of `query_type`: the query engine decides which resources match, `sort` decides their order. Pinned/prioritized resource handling is controlled by the tenant's `pinned_resources_mode` setting (`boost` by default; `top` hard-sorts them first; `ignore` disables them). For `hybrid` search, `boost` folds pinned/priority into the relevance score; for other query types, `ignore` removes the priority sort tier while other modes preserve it. Values: `relevance` (default — best match first; under `hybrid`, geographic proximity is folded into the relevance score), `distance` (nearest first; requires `coords`, otherwise falls back to `relevance`), `name` (alphabetical by resource name), `organization` (alphabetical by provider name). Honored for all query types, including `hybrid`.
   * @default "relevance"
   */
  sort?: "relevance" | "distance" | "name" | "organization";
  /**
   * Opt-in trimming of low-relevance results (hybrid search only; ignored for other query types). `off` (default) returns the full matched set and leaves the response document unchanged. `on` keeps results scoring at least a fraction of the top score — 0.2 of the top, tightened stepwise (up to 0.5) when more than 1,000 results would survive, and never less than the top-20 results' own scores — and **returns everything when the scores are too flat for that to remove anything meaningful** — a uniformly weak result set is reported as such rather than cut arbitrarily. The cut is computed on semantic and lexical relevance only: proximity still filters and ranks, but never decides what is irrelevant, since how far someone will travel is their own choice and not a property of the resource. It is applied as a membership filter rather than a score threshold, so `sort` still orders whatever survives — cut by relevance, then sort by distance, name or organization. When a cutoff applies, `hits.total` reports the kept count and the pre-cutoff total is preserved in `relevance_cutoff.matched_before_cutoff`. A `relevance_cutoff` object is added to the response whenever this param is `on`.
   * @default "off"
   */
  relevance_cutoff?: "off" | "on";
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type SearchControllerGetResourcesPostData = SearchResponseDto;

export interface SearchControllerGetPinsParams {
  /**
   * Matching engine used to select results: `text` (default, lexical), `taxonomy` (HSIS code scope), `more_like_this`, and `hybrid` (lexical + semantic vector + geographic proximity). Orthogonal to `sort`, which controls result ordering.
   * @default "text"
   */
  query_type?: "text" | "taxonomy" | "more_like_this" | "hybrid";
  /**
   * Result offset must stay within Elasticsearch max_result_window: page * limit may not exceed 10000 (ES can only return the first 10000 hits), e.g. with the default limit of 25 the highest page is 400.
   * @min 1
   * @default 1
   */
  page?: number;
  /** Comma delimited list of longitude,latitude */
  coords?: string[];
  /**
   * Search an area instead of a point: one or more Region ids (comma list, up to 20), e.g. `county:53077` or `county:53077,county:53033` — `state:XX`, `county:<5-digit FIPS>`, `place:<7-digit Census GEOID>`, `place:gnis:<8-digit GNIS feature id>` or `zip:<5 digits>`. A resource is returned when its service_area overlaps any of them or its location is inside one; with `distance`, also when its location is within `distance` miles of one (see `radius_match`). Takes precedence over `coords`: `geo_type` is ignored, and `coords`, if sent, only sets the origin for `sort=distance`. Unknown ids are a 400. Ids come from `GET /geocoding/forward` (`region_id`). See docs/area-search.md.
   * @example "county:53077"
   */
  region?: string;
  /**
   * Deprecated and ignored; the response carries `Deprecation: true`. An area search lists resources whose service_area overlaps the area or whose location is inside it. Use `distance` and `radius_match` to reach past it.
   * @deprecated
   */
  area_match?: "located" | "located_or_serving" | "serving";
  /** Only with `region` and `distance` > 0: what the radius reaches. `located`: resources whose location is within `distance` miles of the area. `serving`: resources whose service_area reaches within `distance` miles of it. Absent: the tenant default from the CMS, else `located`. */
  radius_match?: "located" | "serving";
  /** Only with `region`. Which resources with neither a location nor a service_area, which cannot be placed in any area, are also returned in every area search: `none`, `virtual` (only virtual services) or `all`. Absent: the tenant default from the CMS, else `virtual`. */
  unlocated?: "none" | "virtual" | "all";
  filters?: object;
  /** Scope results to resources belonging to a single organization, by its stable organization id (the `organization_id` returned by /suggestion and /organization). Composes with any query_type and with filters. */
  organization_id?: string;
  /** Comma-delimited HSIS taxonomy codes used as a hard scope for hybrid search (e.g. BM-1400,BM-1700) */
  taxonomy?: string | string[];
  /**
   * Radius in miles. With `coords`: resources within this distance of the point. With `region`: miles past the area's outline (0–100, 0 = the area only); the area grown by this many miles is in `GET /regions/:id?distance=`. Otherwise ignored.
   * @min 0
   * @default 0
   */
  distance?: number;
  /**
   * Searcher age used to match minimum_age/service.maximum_age
   * @min 0
   */
  age?: number;
  /**
   * @min 25
   * @max 300
   * @default 25
   */
  limit?: number;
  /** Controls how coords/distance combine with a resource's declared service_area. `distance` 0 (the default) means no radius filter. Omitted (default): a result must be within `distance` of `coords` AND have a service_area that geographically contains the exact `coords` point — both required (a result with no map point skips the distance check). `proximity`: a result with a map point must be within `distance` of `coords`, with no service_area check; a result with no map point is returned only if its service_area contains `coords`. With `distance` 0, `proximity` applies no geo filter. `boundary` (deprecated, use `region`): ignores `coords`/`distance` and instead requires a GeoJSON `geometry` in the POST body — matches any resource whose service_area intersects that shape; POST only, 400s on GET without a body. Ignored when `region` is set. */
  geo_type?: "boundary" | "proximity";
  /**
   * Presentation order of results. Independent of `query_type`: the query engine decides which resources match, `sort` decides their order. Pinned/prioritized resource handling is controlled by the tenant's `pinned_resources_mode` setting (`boost` by default; `top` hard-sorts them first; `ignore` disables them). For `hybrid` search, `boost` folds pinned/priority into the relevance score; for other query types, `ignore` removes the priority sort tier while other modes preserve it. Values: `relevance` (default — best match first; under `hybrid`, geographic proximity is folded into the relevance score), `distance` (nearest first; requires `coords`, otherwise falls back to `relevance`), `name` (alphabetical by resource name), `organization` (alphabetical by provider name). Honored for all query types, including `hybrid`.
   * @default "relevance"
   */
  sort?: "relevance" | "distance" | "name" | "organization";
  /**
   * Opt-in trimming of low-relevance results (hybrid search only; ignored for other query types). `off` (default) returns the full matched set and leaves the response document unchanged. `on` keeps results scoring at least a fraction of the top score — 0.2 of the top, tightened stepwise (up to 0.5) when more than 1,000 results would survive, and never less than the top-20 results' own scores — and **returns everything when the scores are too flat for that to remove anything meaningful** — a uniformly weak result set is reported as such rather than cut arbitrarily. The cut is computed on semantic and lexical relevance only: proximity still filters and ranks, but never decides what is irrelevant, since how far someone will travel is their own choice and not a property of the resource. It is applied as a membership filter rather than a score threshold, so `sort` still orders whatever survives — cut by relevance, then sort by distance, name or organization. When a cutoff applies, `hits.total` reports the kept count and the pre-cutoff total is preserved in `relevance_cutoff.matched_before_cutoff`. A `relevance_cutoff` object is added to the response whenever this param is `on`.
   * @default "off"
   */
  relevance_cutoff?: "off" | "on";
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type SearchControllerGetPinsData = SearchPinsResponseDto;

export interface SearchControllerPredictNeedsClassificationParams {
  query: string;
  /**
   * Number of candidates to request from ML Broker (default 150)
   * @min 1
   * @default 150
   */
  top_k?: number;
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type SearchControllerPredictNeedsClassificationData =
  AiSearchPredictResponseDto;

export interface SearchControllerReRankNeedsClassificationParams {
  /** JSON string map of need weights (URL-encoded), e.g. {"HO-300":0.9,"IC-330":0.08} */
  need_weights: string;
  /**
   * Number of candidates to request from ML Broker (default 150)
   * @min 1
   * @default 150
   */
  top_k?: number;
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type SearchControllerReRankNeedsClassificationData =
  AiSearchReRankResponseDto;

export interface GeocodingControllerForwardGeocodeParams {
  /**
   * Address to geocode
   * @example "123 Main St, New York, NY"
   */
  address: string;
  /**
   * Geocoding module to query
   * @default "mapbox"
   * @example "mapbox"
   */
  provider?: "mapbox" | "opencage";
  /**
   * Maximum number of results to return
   * @min 1
   * @max 10
   * @default 5
   * @example 5
   */
  limit?: number;
  /**
   * Feature types to return, repeated or comma-separated (e.g. "address,poi"). Mapbox only; with the OpenCage provider this is a 400.
   * @example ["address","poi"]
   */
  types?: (
    | "country"
    | "region"
    | "postcode"
    | "district"
    | "place"
    | "locality"
    | "neighborhood"
    | "address"
    | "poi"
  )[];
  /**
   * Bias results toward this point, as "longitude,latitude". Mapbox only; OpenCage ignores it.
   * @example "-78.8986,35.994"
   */
  proximity?: string;
}

export type GeocodingControllerForwardGeocodeData = ForwardGeocodeResponseDto[];

export interface GeocodingControllerReverseGeocodeParams {
  /**
   * Coordinates in format "longitude,latitude"
   * @example "-74.006,40.7128"
   */
  coordinates: any[];
  /**
   * Geocoding module to query
   * @default "mapbox"
   * @example "mapbox"
   */
  provider?: "mapbox" | "opencage";
}

export type GeocodingControllerReverseGeocodeData = ReverseGeocodeResponseDto[];

export interface ShortUrlControllerGetShortUrlByIdParams {
  /**
   * The short ID issued by `POST /short-url`
   * @example "aBcD1234EfGh"
   */
  id: string;
}

export type ShortUrlControllerGetShortUrlByIdData = ShortUrlResponseDto;

export type ShortUrlControllerGetOrCreateShortUrlData = ShortUrlResponseDto;

export type HealthControllerGetStatusData = HealthResponseDto;

export interface FavoriteControllerCreateParams {
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type FavoriteControllerCreateData = any;

export interface FavoriteControllerRemoveParams {
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  favoriteId: string;
  favoriteListId: string;
}

export type FavoriteControllerRemoveData = any;

export interface FavoriteListControllerCreateParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type FavoriteListControllerCreateData = any;

export interface FavoriteListControllerFindAllParams {
  /**
   * @min 1
   * @max 100
   * @default 1
   */
  page?: number;
  /**
   * @min 1
   * @max 300
   * @default 25
   */
  limit?: number;
  search?: string;
  /** Resource ID to check if it exists in each list */
  resource_id?: string;
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type FavoriteListControllerFindAllData = FavoriteListResponseDto;

export interface FavoriteListControllerSyncLocalListParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type FavoriteListControllerSyncLocalListData =
  FavoriteListSyncResponseDto;

export interface FavoriteListControllerSearchParams {
  name?: string;
  exclude?: string;
  /**
   * @min 1
   * @max 100
   * @default 1
   */
  page?: number;
  /**
   * @min 1
   * @max 300
   * @default 25
   */
  limit?: number;
  search?: string;
  /** Resource ID to check if it exists in each list */
  resource_id?: string;
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type FavoriteListControllerSearchData = FavoriteListResponseDto;

export interface FavoriteListControllerFindOneParams {
  /**
   * How much of each resource to return. `list` leaves out `serviceArea`, the service area outline, which is most of the size of a response with many resources. `full` returns everything.
   * @default "full"
   */
  view?: "full" | "list";
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type FavoriteListControllerFindOneData = FavoriteListDetailResponseDto;

export interface FavoriteListControllerUpdateParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type FavoriteListControllerUpdateData = any;

export interface FavoriteListControllerRemoveParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type FavoriteListControllerRemoveData = any;

export interface FavoriteListControllerPurgeParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type FavoriteListControllerPurgeData = any;

export interface ResourceControllerGetResourceByIdParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type ResourceControllerGetResourceByIdData =
  TransformedResourceOpenApiDto;

export interface ResourceControllerGetResourceByOriginalIdParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  /** Original Resource ID */
  id: string;
}

export type ResourceControllerGetResourceByOriginalIdData =
  TransformedResourceOpenApiDto;

export interface ResourceControllerGetResourceTitlesByIdsParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type ResourceControllerGetResourceTitlesByIdsData = any;

export interface ResourceControllerGetResourcesBatchParams {
  /**
   * How much of each resource to return. `list` leaves out `serviceArea`, the service area outline, which is most of the size of a response with many resources. `full` returns everything.
   * @default "full"
   */
  view?: "full" | "list";
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type ResourceControllerGetResourcesBatchData = ResourceBatchResponseDto;

export interface ResourceIdsInternalControllerListIdsParams {
  /**
   * Opaque cursor: the `nextCursor` of the previous page for the same tenant. Omit for the first page.
   * @maxLength 1024
   */
  cursor?: string;
  /**
   * Page size.
   * @min 1
   * @max 10000
   * @default 5000
   */
  limit?: number;
}

export type ResourceIdsInternalControllerListIdsData = ResourceIdPageDto;

export interface SuggestionControllerGetSuggestionsParams {
  /**
   * Search query for taxonomy name or code
   * @default ""
   */
  query?: string;
  /**
   * Page number for pagination
   * @default 1
   */
  page?: any;
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type SuggestionControllerGetSuggestionsData =
  SuggestionCombinedResponseDto;

export interface SuggestionControllerGetTaxonomyTermsByCodeParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type SuggestionControllerGetTaxonomyTermsByCodeData = any;

export interface OrganizationControllerSearchParams {
  /**
   * @min 1
   * @max 50
   * @default 10
   */
  limit?: any;
  /**
   * @min 1
   * @default 1
   */
  page?: any;
  /** Organization name prefix or text for typeahead search */
  query: any;
}

export type OrganizationControllerSearchData = OrganizationSearchResponseDto;

export interface OrganizationControllerGetOrganizationByServiceAtLocationParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  /** service@location id (services[].SERVICE_AT_LOCATIONS[].ID) */
  salId: string;
}

export type OrganizationControllerGetOrganizationByServiceAtLocationData =
  OrganizationDetailResponseDto;

export interface OrganizationControllerGetOrganizationByIdParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  /** Public organizationId */
  id: string;
}

export type OrganizationControllerGetOrganizationByIdData =
  OrganizationDetailResponseDto;

export interface RegionPublicControllerListByStateParams {
  /**
   * Uppercase state or territory postal code.
   * @pattern ^[A-Z]{2}$
   * @example "WA"
   */
  state: string;
  /**
   * Comma-separated Region types to list: `county`, `place`. Absent means both.
   * @example "county,place"
   */
  types?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type RegionPublicControllerListByStateData = StateRegionsResponseDto;

export interface RegionPublicControllerGetParams {
  /**
   * Also return the outline grown by this many miles (`reach_geometry`), the shape `GET /search?region=…&distance=…` reaches. 0–100; 0 or absent: the outline only.
   * @min 0
   * @max 100
   */
  distance?: number;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  /**
   * @pattern ^(state:[A-Z]{2}|county:\d{5}|place:(\d{7}|gnis:\d{8})|zip:\d{5})$
   * @example "county:29095"
   */
  id: string;
}

export type RegionPublicControllerGetData = RegionDetailDto;

export type AnalyticsControllerGetInfoData = AnalyticsInfoResponse;

export interface AnalyticsControllerGetStatsParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
}

export type AnalyticsControllerGetStatsData = StatsResponse;

export interface AnalyticsControllerGetPageviewsParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
  /**
   * IANA timezone
   * @default "UTC"
   * @example "UTC"
   */
  timezone?: string;
}

export type AnalyticsControllerGetPageviewsData = PageviewsResponse[];

export interface AnalyticsControllerGetMetricsParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
  /**
   * IANA timezone
   * @default "UTC"
   * @example "UTC"
   */
  timezone?: string;
}

export type AnalyticsControllerGetMetricsData = AnalyticsMetricsResponse;

export interface AnalyticsControllerGetResourceMetricsParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
}

export type AnalyticsControllerGetResourceMetricsData =
  ResourceMetricsResponse[];

export interface AnalyticsControllerGetSearchesParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
}

export type AnalyticsControllerGetSearchesData = SearchesResponse;

export interface AnalyticsControllerGetZeroResultQueriesParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
}

export type AnalyticsControllerGetZeroResultQueriesData =
  ZeroResultQueriesResponse[];

export interface AnalyticsControllerGetLanguageSwitchesParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
}

export type AnalyticsControllerGetLanguageSwitchesData =
  LanguageSwitchesResponse[];

export interface AnalyticsControllerGetResourceByEntryParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
}

export type AnalyticsControllerGetResourceByEntryData =
  ResourceByEntryResponse[];

export interface AnalyticsControllerGetSessionsParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
  /**
   * Page number for pagination
   * @default 1
   * @example 1
   */
  page?: number;
  /**
   * Number of sessions per page
   * @default 100
   * @example 100
   */
  limit?: number;
}

export type AnalyticsControllerGetSessionsData = PaginatedSessionsResponse;

export interface AnalyticsControllerGetExportSearchDataParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
}

export type AnalyticsControllerGetExportSearchDataData =
  ExportSearchDataResponse;

export interface AnalyticsControllerGetHeatmapParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
}

export type AnalyticsControllerGetHeatmapData = HeatmapPointResponse[];

export interface AnalyticsControllerGetAreaSearchesParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
}

export type AnalyticsControllerGetAreaSearchesData = AreaSearchesResponse;

export interface AnalyticsControllerGetEventValuesParams {
  /**
   * ISO-8601 start date
   * @example "2025-01-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end date. Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2025-01-31T23:59:59Z"
   */
  end: string;
  /**
   * Optional comma-separated Umami website IDs to filter by. If omitted, the tenant root website is used.
   * @example "abc-123,def-456"
   */
  websiteIds?: string;
  /**
   * Umami event name (e.g. search_zero_results)
   * @example "search_zero_results"
   */
  event: string;
  /**
   * Property name to retrieve distinct values for
   * @example "query"
   */
  property: string;
}

export type AnalyticsControllerGetEventValuesData = EventValuesResponse[];

export type AnalyticsControllerGetEventCatalogData =
  EventCatalogEntryResponse[];

export interface AnalyticsControllerGetBlockedTrafficParams {
  /**
   * ISO-8601 start. Rounded down to the UTC hour: the counts have 1-hour resolution.
   * @example "2026-10-01T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end (inclusive: the hour containing it is included). Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2026-10-21T23:59:59Z"
   */
  end: string;
  /**
   * Also return the hourly buckets. Off by default: a 365-day range can hold tens of thousands of them, and totals need none.
   * @default false
   */
  hourly?: boolean;
}

export type AnalyticsControllerGetBlockedTrafficData = BlockedTrafficResponse;

export interface AnalyticsControllerGetCrawlerTrafficParams {
  /**
   * ISO-8601 start. Rounded down to the UTC hour: the counts have 1-hour resolution.
   * @example "2026-11-10T00:00:00Z"
   */
  start: string;
  /**
   * ISO-8601 end (inclusive: the hour containing it is included). Must be ≥ start, not in the future, and within 365 days of start.
   * @example "2026-11-17T23:59:59Z"
   */
  end: string;
  /**
   * Series bucket size. `hour` is allowed for ranges up to 31 days.
   * @default "day"
   */
  granularity?: "hour" | "day";
}

export type AnalyticsControllerGetCrawlerTrafficData = CrawlerTrafficResponse;

export type AnalyticsControllerSendEventData = SendEventResponseDto;

export type AnalyticsControllerSendBatchData = SendBatchResponseDto;

export type BlockedTrafficInternalControllerRecordData =
  RecordBlockedTrafficResponseDto;

export type CrawlerTrafficInternalControllerRecordData =
  RecordCrawlerTrafficResponseDto;

export interface TaxonomyScorecardControllerSearchTaxonomiesParams {
  /**
   * Tenant identifier used to filter taxonomy search results
   * @example "bad518d2-c4f3-4e41-9692-17b48f2f384e"
   */
  tenant_id: string;
  /**
   * Search query for taxonomy name/code
   * @example "BD"
   */
  query: string;
  /**
   * Pagination page index
   * @default 1
   */
  page?: any;
  /**
   * Page size
   * @default 10
   */
  limit?: any;
}

export type TaxonomyScorecardControllerSearchTaxonomiesData =
  SearchScorecardTaxonomiesResponseDto;

export interface TaxonomyScorecardControllerGetTaxonomyConfigurationParams {
  tenantId: string;
  hsisCode: string;
}

export type TaxonomyScorecardControllerGetTaxonomyConfigurationData =
  TaxonomyScorecardResponseDto;

export interface TaxonomyScorecardControllerUpdateTaxonomyConfigurationParams {
  /**
   * When true, saves new version as draft only and keeps active version unchanged
   * @default false
   */
  draft?: boolean;
  tenantId: string;
  hsisCode: string;
}

export type TaxonomyScorecardControllerUpdateTaxonomyConfigurationData =
  UpdateTaxonomyScorecardResponseDto;

export interface TaxonomyScorecardControllerEnableTaxonomyScorecardVersionParams {
  tenantId: string;
  hsisCode: string;
}

export type TaxonomyScorecardControllerEnableTaxonomyScorecardVersionData =
  TaxonomyScorecardResponseDto;

export interface PrintableDirectoryControllerListParams {
  /**
   * @min 1
   * @default 1
   */
  page?: number;
  /**
   * @min 1
   * @max 100
   * @default 20
   */
  limit?: number;
  /** Name search */
  search?: string;
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type PrintableDirectoryControllerListData =
  PrintableDirectoryListResponseDto;

export interface PrintableDirectoryControllerCreateParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type PrintableDirectoryControllerCreateData =
  PrintableDirectoryResponseDto;

export interface PrintableDirectoryControllerGetByIdParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type PrintableDirectoryControllerGetByIdData =
  PrintableDirectoryResponseDto;

export interface PrintableDirectoryControllerUpdateParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type PrintableDirectoryControllerUpdateData =
  PrintableDirectoryResponseDto;

export interface PrintableDirectoryControllerRemoveParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export interface PrintableDirectoryControllerRemoveData {
  /** @example true */
  success?: boolean;
}

export interface PrintableDirectoryControllerCreateSectionParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type PrintableDirectoryControllerCreateSectionData =
  PrintableDirectoryResponseDto;

export interface PrintableDirectoryControllerReorderSectionsParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type PrintableDirectoryControllerReorderSectionsData =
  PrintableDirectoryResponseDto;

export interface PrintableDirectoryControllerUpdateSectionParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
  sectionId: string;
}

export type PrintableDirectoryControllerUpdateSectionData =
  PrintableDirectoryResponseDto;

export interface PrintableDirectoryControllerRemoveSectionParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
  sectionId: string;
}

export type PrintableDirectoryControllerRemoveSectionData =
  PrintableDirectoryResponseDto;

export type PrintableDirectoryControllerCreateSourcePayload =
  | {
      /** @example "query" */
      type: "query";
      query: {
        /** @example "Shelter search" */
        title?: string;
        /** @example {"query":"shelter","query_type":"text","page":1,"limit":25} */
        params: object;
      };
    }
  | {
      /** @example "favorites_list" */
      type: "favorites_list";
      /** @example "favorite-list-id" */
      favoritesListId: string;
    }
  | {
      /** @example "resource_ids" */
      type: "resource_ids";
      /**
       * @minItems 1
       * @example ["resource-1","resource-2"]
       */
      resourceIds: string[];
    };

export interface PrintableDirectoryControllerCreateSourceParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
  sectionId: string;
}

export type PrintableDirectoryControllerCreateSourceData =
  PrintableDirectoryResponseDto;

export interface PrintableDirectoryControllerReorderSourcesParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
  sectionId: string;
}

export type PrintableDirectoryControllerReorderSourcesData =
  PrintableDirectoryResponseDto;

export interface PrintableDirectoryControllerUpdateSourceParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
  sectionId: string;
  sourceId: string;
}

export type PrintableDirectoryControllerUpdateSourceData =
  PrintableDirectoryResponseDto;

export interface PrintableDirectoryControllerRemoveSourceParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
  sectionId: string;
  sourceId: string;
}

export type PrintableDirectoryControllerRemoveSourceData =
  PrintableDirectoryResponseDto;

export interface PrintableDirectoryControllerPreviewParams {
  /**
   * How much of each resource to return. `list` leaves out `serviceArea`, the service area outline, which is most of the size of a response with many resources. `full` returns everything.
   * @default "full"
   */
  view?: "full" | "list";
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type PrintableDirectoryControllerPreviewData =
  PrintableDirectoryPreviewResponseDto;

export interface PrintableDirectoryPublicControllerPreviewParams {
  /**
   * How much of each resource to return. `list` leaves out `serviceArea`, the service area outline, which is most of the size of a response with many resources. `full` returns everything.
   * @default "full"
   */
  view?: "full" | "list";
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  slug: string;
}

export type PrintableDirectoryPublicControllerPreviewData =
  PrintableDirectoryPreviewResponseDto;

export interface PrintableDirectoryDeliveryControllerListParams {
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type PrintableDirectoryDeliveryControllerListData =
  PrintableDirectoryDeliveryListResponseDto;

export interface PrintableDirectoryDeliveryControllerCreateParams {
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
}

export type PrintableDirectoryDeliveryControllerCreateData =
  PrintableDirectoryDeliveryResponseDto;

export interface PrintableDirectoryDeliveryControllerUpdateParams {
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
  deliveryId: string;
}

export type PrintableDirectoryDeliveryControllerUpdateData =
  PrintableDirectoryDeliveryResponseDto;

export interface PrintableDirectoryDeliveryControllerRemoveParams {
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  id: string;
  deliveryId: string;
}

export type PrintableDirectoryDeliveryControllerRemoveData = any;

export interface PrintableDirectoryDeliveryInternalControllerListDueParams {
  /**
   * Calendar date (America/New_York) of the run.
   * @example "2026-10-14"
   */
  date: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type PrintableDirectoryDeliveryInternalControllerListDueData =
  DuePrintableDirectoryDeliveryListResponseDto;

export interface PrintableDirectoryDeliveryInternalControllerClaimParams {
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  deliveryId: string;
}

export type PrintableDirectoryDeliveryInternalControllerClaimData =
  ClaimPrintableDirectoryDeliveryResponseDto;

export interface PrintableDirectoryDeliveryInternalControllerReportResultParams {
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  deliveryId: string;
}

export type PrintableDirectoryDeliveryInternalControllerReportResultData =
  PrintableDirectoryDeliveryResponseDto;

export interface PrintableDirectoryDeliveryInternalControllerPreviewParams {
  /**
   * How much of each resource to return. `list` leaves out `serviceArea`, the service area outline, which is most of the size of a response with many resources. `full` returns everything.
   * @default "full"
   */
  view?: "full" | "list";
  /**
   * Locale override for preview rendering (fallback: header accept-language)
   * @example "en"
   */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  deliveryId: string;
}

export type PrintableDirectoryDeliveryInternalControllerPreviewData =
  PrintableDirectoryPreviewResponseDto;

export interface PrintableGuidePublicControllerPreviewParams {
  /**
   * How much of each resource to return. `list` leaves out `serviceArea`, the service area outline, which is most of the size of a response with many resources. `full` returns everything.
   * @default "full"
   */
  view?: "full" | "list";
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
}

export type PrintableGuidePublicControllerPreviewData = GuidePreviewResponseDto;

export interface ServiceControllerGetServiceByIdParams {
  /** Optional mirror of the resolved accept-language locale, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match the resolved accept-language value or the request is rejected with 400. */
  locale?: string;
  /** Optional mirror of the x-tenant-id header, used as a CDN cache-key workaround for edges that ignore Vary headers. If provided, must exactly match x-tenant-id or the request is rejected with 400. */
  tenant_id?: string;
  /** HSDS serviceId */
  id: string;
}

export type ServiceControllerGetServiceByIdData = ServiceDetailResponseDto;
