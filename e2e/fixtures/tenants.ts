/**
 * Per-tenant fixture data for the multi-tenant e2e matrix (MBOA, WA, VA, PA,
 * AZ across dev/prod - see e2e/AGENTS.md "Multi-tenant test matrix").
 *
 * The active tenant is selected at runtime via `E2E_TENANT_KEY` (set per CI
 * matrix job in `.github/workflows/e2e-tests.yaml`, defaults to `MBOA`
 * locally to preserve the historical single-tenant behavior). The active
 * environment is selected via `E2E_TENANT_ENV` (`dev` | `prod`, defaults to
 * `dev`) and only affects flags that genuinely differ by environment for the
 * same tenant (currently: AI search rollout).
 *
 * Values here are real, live taxonomy codes/labels gathered by crawling each
 * tenant's site - NOT mocked or invented. Tests using this fixture assert
 * content presence (`> 0` results, visible elements) and never assert exact
 * counts, since live data changes over time.
 */

export type TenantKey = 'MBOA' | 'WA' | 'VA' | 'PA' | 'AZ' | 'SCC' | 'DUPAGE';

export type TenantEnv = 'dev' | 'prod';

/**
 * Real, live free-text queries verified (by hand, against the live AI
 * classification service) to deterministically trigger a specific
 * `AiClassificationScenario` for a given tenant. Used by
 * `search-ai-classification.spec.ts` instead of a single `broadQuery` +
 * branching assertions, since the classifier's scenario for a given query is
 * stable across runs but not guessable from the query text alone.
 *
 * There is intentionally no `lowConfidence` entry - no query reliably
 * triggering `search_and_notify_low_confidence` has been found yet for any
 * enabled tenant. Add one (and a corresponding test) once the team finds one.
 */
export type AiScenarioQueries = {
  /** Triggers the direct `search` scenario - no clarification, no notice banner. */
  direct: string;
  /** Triggers `search_and_notify_low_info` with a non-zero result count. */
  lowInfoWithResults: string;
  /** Triggers a clarification scenario (`clarify_low_info` / `clarify_multiple_labels`). */
  clarify: string;
};

/** A place picked in the location field that maps to a Region (docs/area-search.md). */
export type AreaPick = {
  /** Typed into the location field. */
  typed: string;
  /** The exact suggestion to pick. */
  suggestion: string;
  /** Expected `region` in the URL. */
  regionId: string;
  /** Expected name in the map legend ("Search area: …"). */
  legendName: string;
};

/** A place picked in the location field that stays a point + radius search. */
export type PointPick = { typed: string; suggestion: string };

/**
 * Real geocoder suggestions in the tenant's area, one per Region type, for
 * `search-area.spec.ts`. `city` only where the tenant's state has city
 * Regions seeded (WA today); `unseededCity` is a city that has none yet and
 * must fall back to a point search.
 */
export type AreaSearchFixture = {
  state: AreaPick;
  county: AreaPick;
  zip: AreaPick;
  city?: AreaPick;
  unseededCity?: PointPick;
  address: PointPick;
};

export type Place = { location: string; coords: string; region?: string };

export type TenantFixture = {
  key: TenantKey;
  displayName: string;
  /** A broad free-text query expected to return results for this tenant. */
  broadQuery: string;
  /** A real HSDS taxonomy code + its on-site label, used by taxonomy-search tests. */
  taxonomy: { code: string; label: string };
  /**
   * A real city name within this tenant's actual service area, used to
   * exercise location-dependent search UI (facets, sort-by-distance).
   * Deliberately per-tenant rather than a single shared city (e.g.
   * 'minneapolis') - a location far outside a tenant's service area is not
   * guaranteed to return the same non-zero result counts other
   * location-gated assertions rely on.
   */
  testLocation: string;
  /**
   * Two real places of a v2 site: a test searches from `city` when any place
   * will do, and from `town`, which has fewer services.
   */
  v2Places?: { city: Place; town: Place };
  /**
   * Base URL for each environment. Used to derive `E2E_BASE_URL` in CI and
   * local runs unless it is explicitly overridden.
   */
  baseUrl: Record<TenantEnv, string>;
  /** Whether AI classification search is enabled, per environment. */
  aiSearchEnabled: Record<TenantEnv, boolean>;
  /**
   * Whether the site runs v2 search (the `enableV2Api` flag of the site
   * config), per environment. Specs switch on this field, so a run does not
   * depend on a live read. `site-version.spec.ts` fails when it differs from
   * the live site: change the field in the same PR that turns v2 on or off.
   */
  version2Enabled: Record<TenantEnv, boolean>;
  /** Only set for tenants/environments with AI search enabled - see `AiScenarioQueries`. */
  aiScenarioQueries?: AiScenarioQueries;
  /**
   * Whether this tenant's search results page has a facets/filters panel at
   * all. Some tenants (e.g. VA, AZ) don't configure any facets, so
   * facet/filter-dependent tests must not run for them rather than fail or
   * self-skip on an empty checkbox count.
   */
  hasFacets: boolean;
  /**
   * A real, live resource id (dev environment) known to exist on this
   * tenant, used by `search-resource-direct-link.spec.ts` to verify that
   * navigating straight to `/search/{id}` (no search flow) renders that
   * resource. Optional - omitted for tenants without a verified id yet;
   * the spec skips (not fails) for those, same convention as `hasFacets`.
   */
  directResourceId?: string;
  /**
   * Set where a test cannot end a sign-in from the browser, with the reason.
   * The expired sign-in test in `favorites.spec.ts` skips with that text.
   */
  cannotEndSignIn?: string;
  /**
   * Whether organization search (`enableOrganizationSearch`) is enabled,
   * per environment - same shape as `aiSearchEnabled`. Defaults to `false`
   * for every tenant/environment until a tenant actually opts in.
   */
  organizationSearchEnabled: Record<TenantEnv, boolean>;
  /**
   * A real organization id, name (+ optional city, for badge assertions)
   * known to exist on this tenant, and verified NOT to collide with another
   * organization of the exact same name in that tenant - see
   * `docs/search.md`'s "known limitation" note. Required once
   * `organizationSearchEnabled` is true for a tenant/env; omitted until
   * then, same convention as `aiScenarioQueries`.
   */
  organization?: { id: string; name: string; city?: string };
  /**
   * Set only where SEO landing pages are on (docs/landing-pages.md), per
   * environment. `topicSlug` is the English slug of a topic whose state,
   * county and city pages are listed in the HTML sitemap (`/sitemap/<slug>`)
   * and whose state page has results. `state` is the tenant's state code;
   * the CMS spec finds the tenant's pages by it on a shared CMS. The
   * `landing-pages` project skips where it is missing.
   */
  landingPages?: Partial<
    Record<
      TenantEnv,
      { topicSlug: string; taxonomyCode: string; state: string }
    >
  >;
  /**
   * Set only where printable guides are on (docs/guides.md), per
   * environment, with at least one published guide. `onHome` is whether the
   * home page shows the guides section (Guides tab → Home page placement is
   * not "Hidden"). The `guides` project skips where it is missing; guides
   * and areas are found on the live Guides page.
   */
  guides?: Partial<Record<TenantEnv, { onHome: boolean }>>;
  /** Area search picks; see `AreaSearchFixture`. */
  areaSearch: AreaSearchFixture;
  /**
   * Whether Arcjet bot protection is enforced (403) on this tenant's host,
   * per environment: the host is in `ARCJET_ENFORCED_HOSTS` on its
   * DigitalOcean app (docs/bot-protection.md). Where `true`, the suite needs
   * `ARCJET_E2E_BYPASS_TOKEN` to get through, and `arcjet-protection.spec.ts`
   * checks the 403; where `false` that spec skips. Keep in step with the DO
   * env: a quick check is `curl -sL -o /dev/null -w '%{http_code}' -A curl/8
   * <baseUrl>/en/search` (403 = enforced).
   */
  arcjetEnforced: Record<TenantEnv, boolean>;
  /**
   * The Payload CMS that serves this tenant, for the `cms` project
   * (`e2e/cms/`). Set on one tenant per CMS deployment: the super-admin tests
   * run in that tenant's cell. Dev only, on purpose: the CMS tests never run
   * on production, where customers would see the test users' activity, so
   * there is no `prod` key.
   */
  cmsBaseUrl?: { dev: string };
};

export const TENANT_FIXTURES: Record<TenantKey, TenantFixture> = {
  MBOA: {
    key: 'MBOA',
    displayName: 'MN AdResources (MBOA)',
    broadQuery: 'food',
    taxonomy: { code: 'DT-8800', label: 'Tax Help' },
    testLocation: 'Minneapolis',
    baseUrl: {
      dev: 'https://stg-mboa.c211.io/adresources',
      prod: 'https://mn.gov/adresources',
    },
    aiSearchEnabled: { dev: false, prod: false },
    version2Enabled: { dev: false, prod: false },
    // Prod is unenforced on the MBOA app, but mn.gov puts its own bot wall
    // (ShieldSquare) in front, which the e2e bypass does not get through.
    arcjetEnforced: { dev: false, prod: false },
    hasFacets: true,
    directResourceId: '98e5490a-8468-5673-afe3-8baffef6a236',
    organizationSearchEnabled: { dev: false, prod: false },
    areaSearch: {
      state: {
        typed: 'Minnesota',
        suggestion: 'Minnesota, United States',
        regionId: 'state:MN',
        legendName: 'Minnesota',
      },
      county: {
        typed: 'Hennepin County',
        suggestion: 'Hennepin County, Minnesota, United States',
        regionId: 'county:27053',
        legendName: 'Hennepin County, MN',
      },
      zip: {
        typed: '55401',
        suggestion: 'Minneapolis, Minnesota 55401, United States',
        regionId: 'zip:55401',
        legendName: '55401 — Minneapolis, MN',
      },
      unseededCity: {
        typed: 'Saint Paul',
        suggestion: 'Saint Paul, Minnesota, United States',
      },
      address: {
        typed: '350 S 5th St, Minneapolis',
        suggestion:
          '350 South 5th Street, Minneapolis, Minnesota 55415, United States',
      },
    },
  },
  WA: {
    key: 'WA',
    displayName: 'Washington 211',
    broadQuery: 'health',
    taxonomy: { code: 'LV-1600', label: 'Dental Care' },
    testLocation: 'Seattle',
    v2Places: {
      city: {
        location: 'Seattle, Washington',
        coords: '-122.3321,47.6062',
        region: 'place:5363000',
      },
      town: {
        location: 'Yakima, Washington',
        coords: '-120.5059,46.6021',
        region: 'place:5380010',
      },
    },
    baseUrl: {
      dev: 'https://dev-wa211.c211.io',
      prod: 'https://search.wa211.org',
    },
    cmsBaseUrl: { dev: 'https://dev-cms.c211.io' },
    aiSearchEnabled: { dev: true, prod: true },
    version2Enabled: { dev: true, prod: false },
    arcjetEnforced: { dev: false, prod: false },
    aiScenarioQueries: {
      direct: "I'm hungry",
      lowInfoWithResults: 'computer',
      clarify: 'shelter or transport or food',
    },
    hasFacets: true,
    cannotEndSignIn:
      'WA: the browser holds no Keycloak SSO cookie, so logout ends no server session and the refresh token stays valid',
    directResourceId: '01fc1648-60db-59d0-b5fc-ba5027767fb1',
    organizationSearchEnabled: { dev: true, prod: true },
    // No city: WA has `showOrganizationLocationBadge` off, so the badge test
    // skips.
    organization: {
      id: '9152452b-4df5-5d35-aa80-29f8294e9cf9',
      name: 'Northwest Harvest',
    },
    // Every topic-card subtopic, the 39 counties and about 30 cities.
    landingPages: {
      dev: {
        topicSlug: 'food-pantries-banks',
        taxonomyCode: 'BD-1800.2000',
        state: 'WA',
      },
    },
    // The starter guides (docs/guides.md), with ready-made areas.
    guides: { dev: { onHome: true } },
    areaSearch: {
      state: {
        typed: 'Washington',
        suggestion: 'Washington, United States',
        regionId: 'state:WA',
        legendName: 'Washington',
      },
      county: {
        typed: 'King County',
        suggestion: 'King County, Washington, United States',
        regionId: 'county:53033',
        legendName: 'King County, WA',
      },
      zip: {
        typed: '98101',
        suggestion: 'Seattle, Washington 98101, United States',
        regionId: 'zip:98101',
        legendName: '98101 — Seattle, WA',
      },
      city: {
        typed: 'Tacoma',
        suggestion: 'Tacoma, Washington, United States',
        regionId: 'place:5370000',
        legendName: 'Tacoma, WA',
      },
      address: {
        typed: '600 4th Ave, Seattle',
        suggestion: '600 4th Avenue, Seattle, Washington 98104, United States',
      },
    },
  },
  VA: {
    key: 'VA',
    displayName: 'Virginia 211',
    broadQuery: 'food',
    taxonomy: {
      code: 'BH-0500',
      label: 'At Risk/Homeless Housing Related Assistance Programs',
    },
    testLocation: 'Richmond',
    v2Places: {
      city: {
        location: 'Richmond, Virginia',
        coords: '-77.436,37.5407',
        region: 'place:5167000',
      },
      town: {
        location: 'Roanoke, Virginia',
        coords: '-79.9414,37.271',
        region: 'place:5168000',
      },
    },
    baseUrl: {
      dev: 'https://dev-va211.c211.io',
      prod: 'https://search.211virginia.org',
    },
    aiSearchEnabled: { dev: true, prod: false },
    version2Enabled: { dev: true, prod: false },
    arcjetEnforced: { dev: false, prod: true },
    aiScenarioQueries: {
      direct: "I'm hungry",
      lowInfoWithResults: 'computer',
      clarify: 'shelter or transport or food',
    },
    hasFacets: false,
    directResourceId: 'd87e8f4e-9995-546d-b57a-f38cde595304',
    // The flag is on for VA, but the organizations index has no VA entries
    // (checked 2026-12-18), so there is no organization to search for yet.
    organizationSearchEnabled: { dev: false, prod: false },
    areaSearch: {
      state: {
        typed: 'Virginia',
        suggestion: 'Virginia, United States',
        regionId: 'state:VA',
        legendName: 'Virginia',
      },
      county: {
        typed: 'Henrico County',
        suggestion: 'Henrico County, Virginia, United States',
        regionId: 'county:51087',
        legendName: 'Henrico County, VA',
      },
      zip: {
        typed: '23219',
        suggestion: 'Richmond, Virginia 23219, United States',
        regionId: 'zip:23219',
        legendName: '23219 — Richmond, VA',
      },
      address: {
        typed: '900 E Broad St, Richmond',
        suggestion:
          '900 East Broad Street, Richmond, Virginia 23219, United States',
      },
    },
  },
  PA: {
    key: 'PA',
    displayName: 'Pennsylvania 211',
    broadQuery: 'food',
    taxonomy: { code: 'BH-1800.1500-100', label: 'Domestic Violence Shelters' },
    testLocation: 'Philadelphia',
    baseUrl: {
      dev: 'https://dev-pa211.c211.io',
      prod: 'https://search.pa211.org',
    },
    aiSearchEnabled: { dev: false, prod: false },
    version2Enabled: { dev: false, prod: false },
    arcjetEnforced: { dev: false, prod: true },
    hasFacets: true,
    directResourceId: 'aa3e3bb5-b065-5996-9019-e52b75b9a8e8',
    organizationSearchEnabled: { dev: false, prod: false },
    areaSearch: {
      state: {
        typed: 'Pennsylvania',
        suggestion: 'Pennsylvania, United States',
        regionId: 'state:PA',
        legendName: 'Pennsylvania',
      },
      county: {
        typed: 'Philadelphia County',
        suggestion: 'Philadelphia County, Pennsylvania, United States',
        regionId: 'county:42101',
        legendName: 'Philadelphia County, PA',
      },
      zip: {
        typed: '19107',
        suggestion: 'Philadelphia, Pennsylvania 19107, United States',
        regionId: 'zip:19107',
        legendName: '19107 — Philadelphia, PA',
      },
      address: {
        typed: '1400 John F Kennedy Blvd, Philadelphia',
        suggestion:
          '1400 John F. Kennedy Boulevard, Philadelphia, Pennsylvania 19107, United States',
      },
    },
  },
  AZ: {
    key: 'AZ',
    displayName: 'Arizona 211',
    broadQuery: 'food',
    taxonomy: { code: 'BH-1800.8500-185', label: 'Extreme Weather Shelters' },
    testLocation: 'Phoenix',
    baseUrl: {
      dev: 'https://dev-az211.c211.io',
      prod: 'https://search.211arizona.org',
    },
    aiSearchEnabled: { dev: false, prod: false },
    version2Enabled: { dev: false, prod: false },
    arcjetEnforced: { dev: false, prod: true },
    hasFacets: false,
    directResourceId: '0470d494-2311-5dd5-b3d7-584371f872af',
    organizationSearchEnabled: { dev: false, prod: false },
    areaSearch: {
      state: {
        typed: 'Arizona',
        suggestion: 'Arizona, United States',
        regionId: 'state:AZ',
        legendName: 'Arizona',
      },
      county: {
        typed: 'Maricopa County',
        suggestion: 'Maricopa County, Arizona, United States',
        regionId: 'county:04013',
        legendName: 'Maricopa County, AZ',
      },
      zip: {
        typed: '85004',
        suggestion: 'Phoenix, Arizona 85004, United States',
        regionId: 'zip:85004',
        legendName: '85004 — Phoenix, AZ',
      },
      address: {
        typed: '200 W Washington St, Phoenix',
        suggestion:
          '200 West Washington Street, Phoenix, Arizona 85003, United States',
      },
    },
  },
  SCC: {
    key: 'SCC',
    displayName: '211 Santa Cruz County',
    broadQuery: 'food',
    taxonomy: { code: 'ND-1500', label: 'Job Assistance Centers' },
    testLocation: 'Santa Cruz',
    baseUrl: {
      dev: 'https://dev-scc211.c211.io',
      prod: 'https://search.211santacruzcounty.org',
    },
    aiSearchEnabled: { dev: true, prod: true },
    version2Enabled: { dev: false, prod: false },
    arcjetEnforced: { dev: false, prod: true },
    aiScenarioQueries: {
      direct: "I'm hungry",
      lowInfoWithResults: 'computer',
      clarify: 'shelter or transport or food',
    },
    hasFacets: false,
    directResourceId: '21d6b142-6dde-57dd-bbbf-e65139c6ff99',
    organizationSearchEnabled: { dev: true, prod: true },
    organization: {
      id: 'a5694ea2-cfa6-5934-9040-7ab1c7f6c357',
      name: 'COMMUNITY BRIDGES',
      city: 'Felton',
    },
    areaSearch: {
      state: {
        typed: 'California',
        suggestion: 'California, United States',
        regionId: 'state:CA',
        legendName: 'California',
      },
      county: {
        typed: 'Santa Cruz County',
        suggestion: 'Santa Cruz County, California, United States',
        regionId: 'county:06087',
        legendName: 'Santa Cruz County, CA',
      },
      zip: {
        typed: '95060',
        suggestion: 'Santa Cruz, California 95060, United States',
        regionId: 'zip:95060',
        legendName: '95060 — Santa Cruz, CA',
      },
      address: {
        typed: '701 Ocean St, Santa Cruz',
        suggestion:
          '701 Ocean Street, Santa Cruz, California 95060, United States',
      },
    },
  },
  DUPAGE: {
    key: 'DUPAGE',
    displayName: '211 of DuPage County',
    broadQuery: 'food',
    taxonomy: { code: 'BD-1800.2000', label: 'Food Pantries' },
    testLocation: 'Warrenville',
    v2Places: {
      city: {
        location: 'Wheaton, Illinois',
        coords: '-88.107,41.8661',
        region: 'place:1781048',
      },
      town: {
        location: 'Warrenville, Illinois',
        coords: '-88.1734,41.8178',
        region: 'place:1779085',
      },
    },
    baseUrl: {
      dev: 'https://dev-dupage211.c211.io',
      prod: 'https://search.211dupage.gov',
    },
    aiSearchEnabled: { dev: false, prod: false },
    version2Enabled: { dev: true, prod: false },
    arcjetEnforced: { dev: false, prod: true },
    hasFacets: false,
    directResourceId: '041a0d9f-d907-5f9d-a7bf-76854c7afbbf',
    organizationSearchEnabled: { dev: true, prod: true },
    organization: {
      id: '88fdf92d-06d3-50bc-81c7-64c3b2218ae5',
      name: 'Interfaith Food Pantry',
      city: 'Carol Stream',
    },
    areaSearch: {
      state: {
        typed: 'Illinois',
        suggestion: 'Illinois, United States',
        regionId: 'state:IL',
        legendName: 'Illinois',
      },
      county: {
        typed: 'DuPage County',
        suggestion: 'DuPage County, Illinois, United States',
        regionId: 'county:17043',
        legendName: 'DuPage County, IL',
      },
      zip: {
        typed: '60187',
        suggestion: 'Wheaton, Illinois 60187, United States',
        regionId: 'zip:60187',
        legendName: '60187 — Wheaton, IL',
      },
      address: {
        typed: '421 N County Farm Rd, Wheaton',
        suggestion:
          '421 North County Farm Road, Wheaton, Illinois 60187, United States',
      },
    },
  },
};

const DEFAULT_TENANT_KEY: TenantKey = 'MBOA';

export function getCurrentTenantKey(): TenantKey {
  const raw = process.env.E2E_TENANT_KEY?.toUpperCase();
  return raw != null && raw in TENANT_FIXTURES
    ? (raw as TenantKey)
    : DEFAULT_TENANT_KEY;
}

export function getCurrentTenantEnv(): TenantEnv {
  return process.env.E2E_TENANT_ENV?.toLowerCase() === 'prod' ? 'prod' : 'dev';
}

export function getCurrentTenant(): TenantFixture {
  return TENANT_FIXTURES[getCurrentTenantKey()];
}

export function getBaseUrlForCurrentTenant(): string {
  const tenant = getCurrentTenant();
  return tenant.baseUrl[getCurrentTenantEnv()];
}

export function getTestEmailForCurrentTenant(): string {
  const tenant = getCurrentTenant();
  const env = getCurrentTenantEnv();
  return `test-${tenant.key.toLowerCase()}-${env}@c211.io`;
}

/**
 * The dev CMS base URL for the current tenant, or `undefined` when the
 * tenant has none or the environment is not `dev` (CMS tests never run on
 * production).
 */
export function getCmsBaseUrlForCurrentTenant(): string | undefined {
  if (getCurrentTenantEnv() !== 'dev') return undefined;
  return getCurrentTenant().cmsBaseUrl?.dev;
}

/**
 * The CMS test accounts on the current tenant's CMS (dev only): a
 * super-admin, and a tenant-admin on the current tenant.
 */
export function getCmsTestEmailsForCurrentTenant(): {
  superAdmin: string;
  tenantAdmin: string;
} {
  const env = getCurrentTenantEnv();
  return {
    superAdmin: `test-cms-admin-${env}@c211.io`,
    tenantAdmin: `test-cms-${getCurrentTenant().key.toLowerCase()}-${env}@c211.io`,
  };
}

export function isAiSearchEnabledForCurrentTenant(): boolean {
  const tenant = getCurrentTenant();
  return tenant.aiSearchEnabled[getCurrentTenantEnv()];
}

export function isV2SearchEnabledForCurrentTenant(): boolean {
  return getCurrentTenant().version2Enabled[getCurrentTenantEnv()];
}

export function hasFacetsForCurrentTenant(): boolean {
  return getCurrentTenant().hasFacets;
}

export function getDirectResourceIdForCurrentTenant(): string | undefined {
  return getCurrentTenant().directResourceId;
}

/**
 * Returns the current tenant's `aiScenarioQueries`, throwing a clear error if
 * missing rather than letting callers silently skip/branch on `undefined`.
 * Only call this behind an `isAiSearchEnabledForCurrentTenant()` gate.
 */
export function getRequiredAiScenarioQueries(): AiScenarioQueries {
  const tenant = getCurrentTenant();
  if (!tenant.aiScenarioQueries) {
    throw new Error(
      `Tenant "${tenant.key}" has AI search enabled but no aiScenarioQueries fixture - ` +
        'add one to e2e/fixtures/tenants.ts before running search-ai-classification.spec.ts for it.',
    );
  }
  return tenant.aiScenarioQueries;
}

export function getRequiredOrganizationFixture(): {
  id: string;
  name: string;
  city?: string;
} {
  const tenant = getCurrentTenant();
  if (!tenant.organization) {
    throw new Error(
      `Tenant "${tenant.key}" has organization search enabled but no organization fixture - ` +
        'add one to e2e/fixtures/tenants.ts before running search-organization.spec.ts for it.',
    );
  }
  return tenant.organization;
}

/** The landing-pages fixture for the current tenant and environment, if they are on there. */
export function getLandingPagesFixtureForCurrentTenant():
  { topicSlug: string; taxonomyCode: string; state: string } | undefined {
  return getCurrentTenant().landingPages?.[getCurrentTenantEnv()];
}

/** The guides fixture for the current tenant and environment, if guides are on there. */
export function getGuidesFixtureForCurrentTenant():
  { onHome: boolean } | undefined {
  return getCurrentTenant().guides?.[getCurrentTenantEnv()];
}

/** Whether Arcjet enforces (403) on the current tenant's host; see `arcjetEnforced`. */
export function isArcjetEnforcedForCurrentTenant(): boolean {
  return getCurrentTenant().arcjetEnforced[getCurrentTenantEnv()];
}

export function isOrganizationSearchEnabledForCurrentTenant(): boolean {
  const tenant = getCurrentTenant();
  return tenant.organizationSearchEnabled[getCurrentTenantEnv()];
}

/**
 * The tenant's public site (the directory), for projects whose base URL is
 * something else (the CMS): `E2E_BASE_URL`, else the fixture's base URL when
 * a tenant or environment is selected, else localhost (same rule as
 * `playwright.config.ts`).
 */
export function getPublicBaseUrl(): string {
  if (process.env.E2E_BASE_URL) return process.env.E2E_BASE_URL;
  if (process.env.E2E_TENANT_KEY || process.env.E2E_TENANT_ENV) {
    return getBaseUrlForCurrentTenant();
  }
  return 'http://localhost:3000';
}

/**
 * Whether the public site asks for an emailed code before every page
 * (docs/dev-access-gate.md): every dev deployment does
 * (`DEV_ACCESS_GATE_SECRET`), production and a local server do not.
 * `E2E_DEV_ACCESS_GATE=1|0` overrides, e.g. for a local server run with the
 * secret.
 */
export function isDevAccessGateExpected(): boolean {
  const override = process.env.E2E_DEV_ACCESS_GATE?.trim().toLowerCase();
  if (override === '1' || override === 'true') return true;
  if (override === '0' || override === 'false') return false;
  if (getCurrentTenantEnv() !== 'dev') return false;
  const { hostname } = new URL(getPublicBaseUrl());
  return !(
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.localhost')
  );
}

export type V2Place = {
  label: string;
  why: string;
  town?: string;
  regionId?: string;
  zip?: string;
  coords?: [longitude: number, latitude: number];
  localCardsFirst?: number;
};

export type V2ApiSite = {
  key: TenantKey;
  tenantId: string;
  towns: V2Place[];
  zips: V2Place[];
  typed: { query: string; regionId: string; need?: string }[];
  misspelled: { query: string; regionId: string }[];
  ordinary: string[];
  typedCounties: { query: string; regionId: string }[];
  typedAddresses: { query: string; town: string; coords: [number, number] }[];
  notPlaces: string[];
  areas: V2Place[];
  points: V2Place[];
  farPairs: [V2Place, V2Place][];
  topics: string[];
};

const V2_TOPICS = ['BD-1800.2000', 'LV-1600', 'ND-1500'];

const place = (
  label: string,
  why: string,
  rest: Partial<V2Place>,
): V2Place => ({
  label,
  why,
  ...rest,
});

const SEATTLE = place('Seattle', 'biggest city, most services', {
  town: 'Seattle',
  regionId: 'place:5363000',
  coords: [-122.3321, 47.6062],
});
const TOPPENISH = place('Toppenish', 'small town on the Yakama reservation', {
  town: 'Toppenish',
  regionId: 'place:5371960',
  coords: [-120.3087, 46.3774],
  localCardsFirst: 1,
});
const COLVILLE = place('Colville', 'rural north-east county seat', {
  town: 'Colville',
  regionId: 'place:5314170',
  coords: [-117.9055, 48.5466],
  localCardsFirst: 3,
});

const NAPERVILLE = place('Naperville', 'biggest city in the county', {
  town: 'Naperville',
  regionId: 'place:1751622',
  coords: [-88.1535, 41.7508],
});
const WHEATON = place('Wheaton', 'county seat', {
  town: 'Wheaton',
  regionId: 'place:1781048',
  coords: [-88.107, 41.8661],
});
const WEST_CHICAGO = place(
  'West Chicago',
  'small city at the county edge (the county has no rural town)',
  {
    town: 'West Chicago',
    regionId: 'place:1780060',
    coords: [-88.204, 41.8848],
  },
);
const HINSDALE = place('Hinsdale point', 'other side of the county', {
  coords: [-87.937, 41.8009],
});

const RICHMOND = place('Richmond', 'state capital, many services', {
  town: 'Richmond',
  regionId: 'place:5167000',
  coords: [-77.436, 37.5407],
});
const BLACKSBURG = place('Blacksburg', 'college town in the south-west', {
  town: 'Blacksburg',
  regionId: 'place:5107784',
  coords: [-80.4139, 37.2296],
});
const FARMVILLE = place('Farmville', 'small rural town in Southside', {
  town: 'Farmville',
  regionId: 'place:5127440',
  coords: [-78.3919, 37.3021],
});
const MONTEREY = place('Monterey point', 'least populated county', {
  coords: [-79.5806, 38.4118],
});

const typedPlaces = (zip: string, town: V2Place) => [
  { query: zip, regionId: `zip:${zip}` },
  { query: `food ${zip}`, regionId: `zip:${zip}`, need: 'food' },
  { query: town.town!, regionId: town.regionId! },
  { query: `food ${town.town}`, regionId: town.regionId!, need: 'food' },
];

/**
 * Every dev site that serves v2 search. A site listed here must answer:
 * `search-v2-api.spec.ts` fails on a 404 or an empty body, it never skips.
 * The first place of each list must pass on dev: the alarm run uses it.
 */
export const V2_API_SITES: V2ApiSite[] = [
  {
    key: 'WA',
    tenantId: 'bad518d2-c4f3-4e41-9692-17b48f2f384e',
    towns: [SEATTLE, TOPPENISH, COLVILLE],
    zips: [
      place('98402', 'downtown Tacoma ZIP', { zip: '98402' }),
      place('98101', 'downtown Seattle ZIP', { zip: '98101' }),
      place('98004', 'Bellevue ZIP', { zip: '98004' }),
      place('99201', 'downtown Spokane ZIP', { zip: '99201' }),
    ],
    typed: typedPlaces('98402', SEATTLE),
    misspelled: [
      { query: 'rent payment seattl', regionId: SEATTLE.regionId! },
      { query: 'rent payment seatle', regionId: SEATTLE.regionId! },
      { query: 'rent payment seattel', regionId: SEATTLE.regionId! },
      { query: 'food spokan', regionId: 'place:5367000' },
      { query: 'food spokne', regionId: 'place:5367000' },
      { query: 'food tacma', regionId: 'place:5370000' },
      { query: 'food yakma', regionId: 'place:5380010' },
      { query: 'food bellingam', regionId: 'place:5305280' },
      { query: 'food vancover', regionId: 'place:5374060' },
      { query: 'food evrett', regionId: 'place:5322640' },
    ],
    ordinary: [
      'grants for single parents',
      'summer camp for kids',
      'rent assistance',
      'food bank',
      'utility bill help',
      'dental care for seniors',
      'bus passes',
      'mental health counseling',
      'child care',
      'diapers',
      'legal aid for eviction',
      'job training',
      'domestic violence shelter',
      'free clothing',
      'veterans housing',
      'wheelchair ramp',
      'drug treatment',
      'tax preparation',
      'senior center',
      'summer meals',
    ],
    notPlaces: ['summer meals'],
    typedCounties: [
      { query: 'food in Okanogan County', regionId: 'county:53047' },
    ],
    typedAddresses: [
      {
        query: 'food 400 Broad St Seattle WA',
        town: 'Seattle',
        coords: [-122.3493, 47.6205],
      },
      {
        query: 'food 402 S 4th Ave Yakima',
        town: 'Yakima',
        coords: [-120.5124, 46.5948],
      },
    ],
    areas: [
      SEATTLE,
      place('ZIP 98101', 'downtown Seattle ZIP area', {
        regionId: 'zip:98101',
      }),
      place('Okanogan County', 'large rural county', {
        regionId: 'county:53047',
      }),
    ],
    points: [
      SEATTLE,
      COLVILLE,
      place('600 4th Ave, Seattle', 'street address', {
        coords: [-122.3305, 47.604],
      }),
    ],
    farPairs: [[SEATTLE, COLVILLE]],
    topics: V2_TOPICS,
  },
  {
    key: 'DUPAGE',
    tenantId: '53fe1d2f-7366-4535-be92-400f701f0ab9',
    towns: [NAPERVILLE, WHEATON, WEST_CHICAGO],
    zips: [
      place('60187', 'Wheaton ZIP', { zip: '60187' }),
      place('60540', 'Naperville ZIP', { zip: '60540' }),
    ],
    typed: typedPlaces('60187', WHEATON),
    misspelled: [{ query: 'food napervile', regionId: NAPERVILLE.regionId! }],
    ordinary: [],
    notPlaces: [],
    typedCounties: [
      { query: 'food in DuPage County', regionId: 'county:17043' },
    ],
    typedAddresses: [
      {
        query: 'food 421 N County Farm Rd Wheaton IL',
        town: 'Wheaton',
        coords: [-88.1305, 41.872],
      },
    ],
    areas: [
      WHEATON,
      place('ZIP 60187', 'Wheaton ZIP area', { regionId: 'zip:60187' }),
      place('DuPage County', 'the whole county', { regionId: 'county:17043' }),
    ],
    points: [
      WHEATON,
      WEST_CHICAGO,
      place('421 N County Farm Rd, Wheaton', 'street address', {
        coords: [-88.1305, 41.872],
      }),
    ],
    farPairs: [[WEST_CHICAGO, HINSDALE]],
    topics: V2_TOPICS,
  },
  {
    key: 'VA',
    tenantId: '06f86a2b-c060-4374-8aca-3d70b280cb24',
    towns: [RICHMOND, BLACKSBURG, FARMVILLE],
    zips: [
      place('23219', 'downtown Richmond ZIP', { zip: '23219' }),
      place('24060', 'Blacksburg ZIP', { zip: '24060' }),
    ],
    typed: [
      ...typedPlaces('23219', RICHMOND),
      { query: 'Roanoke School', regionId: 'place:5168000', need: 'school' },
    ],
    misspelled: [{ query: 'food richmnd', regionId: RICHMOND.regionId! }],
    ordinary: [],
    notPlaces: [],
    typedCounties: [
      { query: 'food in Highland County', regionId: 'county:51091' },
    ],
    typedAddresses: [
      {
        query: 'food 900 E Broad St Richmond VA',
        town: 'Richmond',
        coords: [-77.4335, 37.5407],
      },
    ],
    areas: [
      RICHMOND,
      place('ZIP 23219', 'downtown Richmond ZIP area', {
        regionId: 'zip:23219',
      }),
      place('Highland County', 'least populated county', {
        regionId: 'county:51091',
      }),
    ],
    points: [
      RICHMOND,
      MONTEREY,
      place('900 E Broad St, Richmond', 'street address', {
        coords: [-77.435, 37.54],
      }),
    ],
    farPairs: [[RICHMOND, BLACKSBURG]],
    topics: V2_TOPICS,
  },
];

export const v2ApiSitesOn = (env: TenantEnv): V2ApiSite[] =>
  V2_API_SITES.filter((site) => TENANT_FIXTURES[site.key].version2Enabled[env]);

/** The site the v2 API checks call: `E2E_BASE_URL` for a local run, else dev. */
export const v2ApiBaseUrlOf = (key: TenantKey) =>
  process.env.E2E_BASE_URL || TENANT_FIXTURES[key].baseUrl.dev;

export const v2EnabledTenantsWithoutApiSite = (env: TenantEnv): TenantKey[] =>
  (Object.keys(TENANT_FIXTURES) as TenantKey[]).filter(
    (key) =>
      TENANT_FIXTURES[key].version2Enabled[env] &&
      !V2_API_SITES.some((site) => site.key === key),
  );
