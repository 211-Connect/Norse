/**
 * Plural forms i18next looks up beyond English's `_one` and `_other`. A form
 * a locale lacks is shown in English, so every counted string needs all of
 * its language's forms.
 */

/** Counts checked for a form; only counts of a million and up need others. */
const MAX_COUNT = 1000;

/** The plural forms `locale` uses for whole numbers, e.g. one, few, many. */
export function pluralFormsFor(locale: string): string[] {
  // An unknown language would get the rules of the machine's own locale.
  if (Intl.PluralRules.supportedLocalesOf(locale).length === 0) {
    return ['one', 'other'];
  }
  const rules = new Intl.PluralRules(locale);
  const forms = new Set<string>(['other']);
  for (let count = 0; count <= MAX_COUNT; count++) {
    forms.add(rules.select(count));
  }
  return [...forms];
}

/** The counted strings of a flat English file: keys without their suffix. */
export function countedKeys(english: Record<string, string>): string[] {
  return Object.keys(english)
    .filter((key) => key.endsWith('_other'))
    .map((key) => key.slice(0, -'_other'.length))
    .filter((key) => `${key}_one` in english);
}

/**
 * The plural forms missing from `target`, filled with its `_other` text:
 * right language, though the grammar may need a hand. Strings with no
 * `_other` yet are skipped.
 */
export function missingPluralForms(
  english: Record<string, string>,
  target: Record<string, string>,
  locale: string,
): Record<string, string> {
  const missing: Record<string, string> = {};
  const forms = pluralFormsFor(locale);
  for (const key of countedKeys(english)) {
    const other = target[`${key}_other`];
    if (!other?.trim()) continue;
    for (const form of forms) {
      if (!target[`${key}_${form}`]?.trim()) missing[`${key}_${form}`] = other;
    }
  }
  return missing;
}
