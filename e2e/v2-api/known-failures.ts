type KnownFailure = {
  assertion: string;
  reason: string;
  unstable?: boolean;
};

const MISSPELLED =
  'fix step post-e2e-fixes-sweep, known-failures-1218 row 36: a misspelled town is neither set nor offered';
const TOWN_TOO_FEW =
  "fix step post-e2e-fixes-sweep, known-failures-1218 row 37: too few in-town services in the top 10 for 'food in <town>'";
const TOWN_BEHIND =
  "ISS-3310: for 'food in <town>', services outside the town or without a map point stand above the town's own services";

export const KNOWN_FAILURES: Record<string, KnownFailure> = {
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
  'WA: a town in the query returns results in that town [Colville]': {
    assertion: 'town results in the top 3 cards',
    reason: TOWN_BEHIND,
    unstable: true,
  },
  'DUPAGE: a town in the query returns results in that town [Naperville]': {
    assertion: 'town results in the top 10',
    reason: TOWN_BEHIND,
  },
  'VA: a town in the query returns results in that town [Farmville]': {
    assertion: 'town results in the top 10',
    reason: TOWN_BEHIND,
  },
};
