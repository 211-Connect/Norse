export const KNOWN_FAILURES: Record<string, string> = {
  'WA: a town search differs from a point search in it [Toppenish]':
    'a town search ignores the point: the top 10 order changes when a point is added (near-equal results swap, so this can pass at times)',
  'WA: a Tier 1 need name asks a blocking question first [Food & Water]':
    'the need question sits beside the results, not before them',
  'WA: a Tier 1 need name asks a blocking question first [Health]':
    'the need question sits beside the results, not before them',
  'DUPAGE: "food" returns N-FOD results':
    "Pet Food services rank in the top 5 for 'food'",
  'DUPAGE: a town in the query returns results in that town [Wheaton]':
    "too few in-town services in the top 10 for 'food in <town>'",
  'DUPAGE: a town in the query returns results in that town [West Chicago]':
    "too few in-town services in the top 10 for 'food in <town>'",
  'DUPAGE: a ZIP code alone returns results [60187]':
    'the ZIP alone in the search bar returns no results',
  'DUPAGE: a town search differs from a point search in it [Naperville]':
    'a town search ignores the point: the top 10 order changes when a point is added',
  'DUPAGE: a town search differs from a point search in it [Wheaton]':
    'a town search ignores the point: the top 10 order changes when a point is added',
  'DUPAGE: a town search differs from a point search in it [West Chicago]':
    'a town search ignores the point: the top 10 order changes when a point is added',
  'VA: a town in the query returns results in that town [Farmville]':
    "too few in-town services in the top 10 for 'food in <town>'",
  'VA: a town search differs from a point search in it [Blacksburg]':
    'a town search ignores the point: the top 10 order changes when a point is added (near-equal results swap, so this can pass at times)',
  'VA: a town search differs from a point search in it [Farmville]':
    'a town search ignores the point: the top 10 order changes when a point is added (near-equal results swap, so this can pass at times)',
};
