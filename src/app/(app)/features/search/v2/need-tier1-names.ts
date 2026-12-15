// Hand-written short tier-1 names (Lucas 2026-12-10) for tabs and chips; one word where possible.
export const NEED_TIER1_NAMES: ReadonlyMap<string, string> = new Map([
  ['N-HOU', 'Housing'],
  ['N-FOD', 'Food'],
  ['N-MON', 'Money'],
  ['N-ESS', 'Essentials'],
  ['N-COM', 'Phone'],
  ['N-HLT', 'Health'],
  ['N-DLC', 'Care'],
  ['N-MHS', 'Mental Health'],
  ['N-SAF', 'Safety'],
  ['N-REL', 'Community'],
  ['N-WRK', 'Work'],
  ['N-LRN', 'Learning'],
  ['N-TRN', 'Transportation'],
  ['N-LEG', 'Legal'],
  ['N-ACC', 'Access'],
  ['N-DIS', 'Disaster'],
]);

const AREA_QUESTION_ID = /^(?:area|broaden):(N-[A-Z]{3})/;

export function withShortAreaName(
  question: { id: string; text: string },
  displayName: (code: string) => string | undefined,
): string {
  const code = AREA_QUESTION_ID.exec(question.id)?.[1];
  const short = code ? NEED_TIER1_NAMES.get(code) : undefined;
  const full = code ? displayName(code) : undefined;
  if (!short || !full || !question.text.includes(full)) return question.text;
  return question.text.replace(full, () => short);
}
