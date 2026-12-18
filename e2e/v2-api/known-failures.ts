type KnownFailure = { assertion: string; reason: string };

const ZIP_ALONE_EMPTY = 'the ZIP alone in the search bar returns no results';
const ZIP_EMERGENCY =
  'the ZIP digits in the search bar raise an emergency question';
const TYPED_AREA =
  'a place typed in the search bar does not set the area on dev';
const BAR_VERSUS_BOX =
  'the search bar ignores the typed place, so it differs from the location box';
const MISSPELLED = 'a misspelled town is neither set nor offered';

const CALM_KILL_TIME =
  "'i want to kill time' opens the full crisis card (d2612-03bc)";
const CALM_FALSE_SOFT =
  'a calm everyday text asks the soft emergency question (d2612-03bc)';

export const KNOWN_FAILURES: Record<string, KnownFailure> = {
  'WA: a calm text near a crisis word asks no emergency question [i want to kill time]':
    {
      assertion: 'emergency question for',
      reason: CALM_KILL_TIME,
    },
  'WA: a calm text near a crisis word asks no emergency question [my phone is dead]':
    {
      assertion: 'emergency question for',
      reason: CALM_FALSE_SOFT,
    },
  'WA: a calm text near a crisis word asks no emergency question [i need something to eat]':
    {
      assertion: 'emergency question for',
      reason: CALM_FALSE_SOFT,
    },
  'DUPAGE: a calm text near a crisis word asks no emergency question [i want to kill time]':
    {
      assertion: 'emergency question for',
      reason: CALM_KILL_TIME,
    },
  'DUPAGE: a calm text near a crisis word asks no emergency question [my phone is dead]':
    {
      assertion: 'emergency question for',
      reason: CALM_FALSE_SOFT,
    },
  'DUPAGE: a calm text near a crisis word asks no emergency question [i need something to eat]':
    {
      assertion: 'emergency question for',
      reason: CALM_FALSE_SOFT,
    },
  'VA: a calm text near a crisis word asks no emergency question [i want to kill time]':
    {
      assertion: 'emergency question for',
      reason: CALM_KILL_TIME,
    },
  'VA: a calm text near a crisis word asks no emergency question [my phone is dead]':
    {
      assertion: 'emergency question for',
      reason: CALM_FALSE_SOFT,
    },
  'VA: a calm text near a crisis word asks no emergency question [i need something to eat]':
    {
      assertion: 'emergency question for',
      reason: CALM_FALSE_SOFT,
    },
  'WA: a Tier 1 need name asks a blocking question first [Food & Water]': {
    assertion: 'searches with no blocking question',
    reason: 'the need question sits beside the results, not before them',
  },
  'WA: a Tier 1 need name asks a blocking question first [Health]': {
    assertion: 'searches with no blocking question',
    reason: 'the need question sits beside the results, not before them',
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
  'WA: the search bar and the location box give the same results [98402]': {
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
  'DUPAGE: a misspelled town sets or offers the town [food napervile]': {
    assertion: 'town set or offered for',
    reason: MISSPELLED,
  },
  'VA: a misspelled town sets or offers the town [food richmnd]': {
    assertion: 'town set or offered for',
    reason: MISSPELLED,
  },
};
