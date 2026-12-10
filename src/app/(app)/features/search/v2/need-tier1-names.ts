// Copied from Norse-API src/v2/rules/sune-v1-needs.ts (SUNE_TIER1). Trial only: a later PR moves tier-1 names into the v2 response.
export const NEED_TIER1_NAMES: ReadonlyMap<string, string> = new Map([
  ['N-HOU', 'Housing'],
  ['N-FOD', 'Food & Water'],
  ['N-MON', 'Money, Income & Benefits'],
  ['N-ESS', 'Household Essentials'],
  ['N-COM', 'Phone & Internet'],
  ['N-HLT', 'Health'],
  ['N-DLC', 'Daily Living & Care'],
  ['N-MHS', 'Mental Health & Substance Use'],
  ['N-SAF', 'Safety'],
  ['N-REL', 'Relationships & Community'],
  ['N-WRK', 'Work'],
  ['N-LRN', 'Learning'],
  ['N-TRN', 'Transportation'],
  ['N-LEG', 'Legal Standing, Records & Justice'],
  ['N-ACC', 'Access & Navigation'],
  ['N-DIS', 'Disaster & Community Emergency'],
]);
