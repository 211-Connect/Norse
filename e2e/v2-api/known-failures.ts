type KnownFailure = { assertion: string; reason: string };

const ZIP_EMERGENCY =
  'fix step post-e2e-fixes-sweep, known-failures-1218 row 39: the ZIP digits in the search bar raise an emergency question';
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
  'WA: a typed ZIP asks no emergency question [food 98101]': {
    assertion: 'emergency question for',
    reason: ZIP_EMERGENCY,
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
  'DUPAGE: a misspelled town sets or offers the town [food napervile]': {
    assertion: 'town set or offered for',
    reason: MISSPELLED,
  },
  'VA: a misspelled town sets or offers the town [food richmnd]': {
    assertion: 'town set or offered for',
    reason: MISSPELLED,
  },
};
