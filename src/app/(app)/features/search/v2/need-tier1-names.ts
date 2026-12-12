// Hand-written short tier-1 names (Lucas 2026-12-10) for tabs and chips; one word where possible.
const TIER1_ROWS = [
  ['N-HOU', 'Housing', 'Vivienda'],
  ['N-FOD', 'Food', 'Comida'],
  ['N-MON', 'Money', 'Dinero'],
  ['N-ESS', 'Essentials', 'Artículos básicos'],
  ['N-COM', 'Phone', 'Teléfono'],
  ['N-HLT', 'Health', 'Salud'],
  ['N-DLC', 'Daily Care', 'Cuidado'],
  ['N-MHS', 'Mental Health', 'Salud mental'],
  ['N-SAF', 'Safety', 'Seguridad'],
  ['N-REL', 'Community', 'Comunidad'],
  ['N-WRK', 'Work', 'Trabajo'],
  ['N-LRN', 'Learning', 'Estudios'],
  ['N-TRN', 'Transportation', 'Transporte'],
  ['N-LEG', 'Legal', 'Legal'],
  ['N-ACC', 'Finding Help', 'Orientación'],
  ['N-DIS', 'Disaster', 'Desastres'],
] as const;

const NAMES_BY_LANGUAGE = new Map<string, ReadonlyMap<string, string>>([
  ['en', new Map<string, string>(TIER1_ROWS.map(([code, en]) => [code, en]))],
  ['es', new Map<string, string>(TIER1_ROWS.map(([code, , es]) => [code, es]))],
]);

const NO_NAMES: ReadonlyMap<string, string> = new Map();

export const tier1Names = (locale: string): ReadonlyMap<string, string> =>
  NAMES_BY_LANGUAGE.get(locale.split('-')[0]) ?? NO_NAMES;

const AREA_QUESTION_ID = /^(?:area|broaden):(N-[A-Z]{3})/;

export function withShortAreaName(
  question: { id: string; text: string },
  displayName: (code: string) => string | undefined,
  locale: string,
): string {
  const code = AREA_QUESTION_ID.exec(question.id)?.[1];
  const short = code ? tier1Names(locale).get(code) : undefined;
  const full = code ? displayName(code) : undefined;
  if (!short || !full || !question.text.includes(full)) return question.text;
  return question.text.replace(full, () => short);
}
