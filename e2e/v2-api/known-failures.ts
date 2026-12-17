export const KNOWN_FAILURES: Record<string, string> = {
  'WA: a town search differs from a point search in it [Toppenish]':
    'adding a point to a town search swaps two records of one food program (the nearer one moves up)',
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
  'VA: a town in the query returns results in that town [Farmville]':
    "too few in-town services in the top 10 for 'food in <town>'",
};
