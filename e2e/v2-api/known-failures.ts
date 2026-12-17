type KnownFailure = { assertion: string; reason: string };

export const KNOWN_FAILURES: Record<string, KnownFailure> = {
  'WA: a town search differs from a point search in it [Toppenish]': {
    assertion: 'a town search ignores the point',
    reason:
      'adding a point to a town search swaps two records of one food program (the nearer one moves up)',
  },
  'WA: a Tier 1 need name asks a blocking question first [Food & Water]': {
    assertion: 'searches with no blocking question',
    reason: 'the need question sits beside the results, not before them',
  },
  'WA: a Tier 1 need name asks a blocking question first [Health]': {
    assertion: 'searches with no blocking question',
    reason: 'the need question sits beside the results, not before them',
  },
  'DUPAGE: a town in the query returns results in that town [Naperville]': {
    assertion: 'town results in the top',
    reason: "too few in-town services in the top 10 for 'food in <town>'",
  },
  'DUPAGE: a town in the query returns results in that town [Wheaton]': {
    assertion: 'town results in the top',
    reason: "too few in-town services in the top 10 for 'food in <town>'",
  },
  'DUPAGE: a town in the query returns results in that town [West Chicago]': {
    assertion: 'town results in the top',
    reason: "too few in-town services in the top 10 for 'food in <town>'",
  },
  'DUPAGE: a ZIP code alone returns results [60187]': {
    assertion: 'results for "60187"',
    reason: 'the ZIP alone in the search bar returns no results',
  },
  'VA: a town in the query returns results in that town [Farmville]': {
    assertion: 'town results in the top',
    reason: "too few in-town services in the top 10 for 'food in <town>'",
  },
};
