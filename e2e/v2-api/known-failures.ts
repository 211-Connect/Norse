type KnownFailure = { assertion: string; reason: string };

const ZIP_ALONE_EMPTY =
  'fix step post-e2e-fixes-sweep, known-failures-1218 row 34: the ZIP alone in the search bar returns no results';
const ZIP_EMERGENCY =
  'fix step post-e2e-fixes-sweep, known-failures-1218 row 39: the ZIP digits in the search bar raise an emergency question';
const TYPED_AREA =
  'fix step post-e2e-fixes-sweep, known-failures-1218 row 35: a place typed in the search bar does not set the area on dev';
const BAR_VERSUS_BOX =
  'fix step post-e2e-fixes-sweep, known-failures-1218 row 35: the search bar ignores the typed place, so it differs from the location box';
const MISSPELLED =
  'fix step post-e2e-fixes-sweep, known-failures-1218 row 36: a misspelled town is neither set nor offered';
const TOWN_TOO_FEW =
  "fix step post-e2e-fixes-sweep, known-failures-1218 row 37: too few in-town services in the top 10 for 'food in <town>'";
const NEED_BESIDE =
  'fix step d2612-3e1e (Food and Health need question decision), known-failures-1218 row 38: the need question sits beside the results, not before them';

export const KNOWN_FAILURES: Record<string, KnownFailure> = {
  'WA: a Tier 1 need name asks a blocking question first [Food & Water]': {
    assertion: 'searches with no blocking question',
    reason: NEED_BESIDE,
  },
  'WA: a Tier 1 need name asks a blocking question first [Health]': {
    assertion: 'searches with no blocking question',
    reason: NEED_BESIDE,
  },
  'DUPAGE: a town in the query returns results in that town [Naperville]': {
    assertion: 'town results in the top',
    reason: TOWN_TOO_FEW,
  },
  'DUPAGE: a town in the query returns results in that town [Wheaton]': {
    assertion: 'town results in the top',
    reason: TOWN_TOO_FEW,
  },
  'DUPAGE: a town in the query returns results in that town [West Chicago]': {
    assertion: 'town results in the top',
    reason: TOWN_TOO_FEW,
  },
  'DUPAGE: a ZIP code alone returns results [60187]': {
    assertion: 'results for "60187"',
    reason: 'the ZIP alone in the search bar returns no results',
  },
  'VA: a town in the query returns results in that town [Farmville]': {
    assertion: 'town results in the top',
    reason: TOWN_TOO_FEW,
  },
  'WA: a ZIP code alone returns results [98004]': {
    assertion: 'results for',
    reason: ZIP_ALONE_EMPTY,
  },
  'WA: a ZIP code alone returns results [99201]': {
    assertion: 'results for',
    reason: ZIP_ALONE_EMPTY,
  },
  'WA: a typed ZIP asks no emergency question [98101]': {
    assertion: 'emergency question for',
    reason: ZIP_EMERGENCY,
  },
  'WA: a typed ZIP asks no emergency question [food 98101]': {
    assertion: 'emergency question for',
    reason: ZIP_EMERGENCY,
  },
  'WA: a place typed in the search bar sets the area [98402]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'WA: a place typed in the search bar sets the area [food 98402]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'WA: a place typed in the search bar sets the area [Seattle]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'WA: a place typed in the search bar sets the area [food Seattle]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'WA: the search bar and the location box give the same results [98402]': {
    assertion: 'same results as the location box',
    reason: BAR_VERSUS_BOX,
  },
  'WA: the search bar and the location box give the same results [food 98402]':
    {
      assertion: 'same results as the location box',
      reason: BAR_VERSUS_BOX,
    },
  'WA: the search bar and the location box give the same results [Seattle]': {
    assertion: 'same results as the location box',
    reason: BAR_VERSUS_BOX,
  },
  'WA: the search bar and the location box give the same results [food Seattle]':
    {
      assertion: 'same results as the location box',
      reason: BAR_VERSUS_BOX,
    },
  'WA: a misspelled town sets or offers the town [rent payment seattl]': {
    assertion: 'town set or offered for',
    reason: MISSPELLED,
  },
  'WA: a misspelled town sets or offers the town [rent payment seatle]': {
    assertion: 'town set or offered for',
    reason: MISSPELLED,
  },
  'WA: a misspelled town sets or offers the town [food spokan]': {
    assertion: 'town set or offered for',
    reason: MISSPELLED,
  },
  'DUPAGE: a ZIP code alone returns results [60540]': {
    assertion: 'results for',
    reason: ZIP_ALONE_EMPTY,
  },
  'DUPAGE: a place typed in the search bar sets the area [60187]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'DUPAGE: a place typed in the search bar sets the area [food 60187]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'DUPAGE: a place typed in the search bar sets the area [Wheaton]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'DUPAGE: a place typed in the search bar sets the area [food Wheaton]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'DUPAGE: the search bar and the location box give the same results [60187]': {
    assertion: 'same results as the location box',
    reason: BAR_VERSUS_BOX,
  },
  'DUPAGE: the search bar and the location box give the same results [food 60187]':
    {
      assertion: 'same results as the location box',
      reason: BAR_VERSUS_BOX,
    },
  'DUPAGE: the search bar and the location box give the same results [Wheaton]':
    {
      assertion: 'same results as the location box',
      reason: BAR_VERSUS_BOX,
    },
  'DUPAGE: the search bar and the location box give the same results [food Wheaton]':
    {
      assertion: 'same results as the location box',
      reason: BAR_VERSUS_BOX,
    },
  'DUPAGE: a misspelled town sets or offers the town [food napervile]': {
    assertion: 'town set or offered for',
    reason: MISSPELLED,
  },
  'VA: a ZIP code alone returns results [24060]': {
    assertion: 'results for',
    reason: ZIP_ALONE_EMPTY,
  },
  'VA: a place typed in the search bar sets the area [23219]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'VA: a place typed in the search bar sets the area [food 23219]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'VA: a place typed in the search bar sets the area [Richmond]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'VA: a place typed in the search bar sets the area [food Richmond]': {
    assertion: 'area set from the typed text',
    reason: TYPED_AREA,
  },
  'VA: the search bar and the location box give the same results [23219]': {
    assertion: 'same results as the location box',
    reason: BAR_VERSUS_BOX,
  },
  'VA: the search bar and the location box give the same results [food 23219]':
    {
      assertion: 'same results as the location box',
      reason: BAR_VERSUS_BOX,
    },
  'VA: the search bar and the location box give the same results [Richmond]': {
    assertion: 'same results as the location box',
    reason: BAR_VERSUS_BOX,
  },
  'VA: the search bar and the location box give the same results [food Richmond]':
    {
      assertion: 'same results as the location box',
      reason: BAR_VERSUS_BOX,
    },
  'VA: a misspelled town sets or offers the town [food richmnd]': {
    assertion: 'town set or offered for',
    reason: MISSPELLED,
  },
};
