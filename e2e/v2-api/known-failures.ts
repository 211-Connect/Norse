type KnownFailure = {
  assertion: string;
  reason: string;
  unstable?: boolean;
};

const TOWN_TOO_FEW =
  "fix step post-e2e-fixes-sweep, known-failures-1218 row 37: too few in-town services in the top 10 for 'food in <town>'";
const TOWN_BEHIND =
  "ISS-3310: for 'food in <town>', services outside the town or without a map point stand above the town's own services";

export const KNOWN_FAILURES: Record<string, KnownFailure> = {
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
