export const VISIBLE_NEEDS = 3;

export type Chip = { code: string; name: string; matched: boolean };

const looksLikeCode = (name: string, code: string) =>
  name.trim().toLowerCase() === code.trim().toLowerCase() ||
  /^[a-z]{1,6}-\d{1,3}$/i.test(name.trim());

export function chipsOf(
  taxonomies: { code?: string; name?: string }[] | undefined,
  matchedNeeds: { code: string; label: string }[] | undefined,
): Chip[] {
  const matched = new Map(
    (matchedNeeds ?? []).map((need) => [need.code, need.label]),
  );
  const chips: Chip[] = [];
  const seen = new Set<string>();
  for (const [code, label] of matched) {
    chips.push({ code, name: label, matched: true });
    seen.add(code);
  }
  for (const tax of taxonomies ?? []) {
    if (!tax?.code || !tax.name || seen.has(tax.code)) continue;
    if (looksLikeCode(tax.name, tax.code)) continue;
    seen.add(tax.code);
    chips.push({ code: tax.code, name: tax.name, matched: false });
  }
  return chips;
}

export function matchedNeedsOf(
  matchedCodes: readonly string[] | undefined,
  selected: readonly string[],
  taxonomies: { code?: string; name?: string }[] | undefined,
  needLabel: (code: string) => string,
): { code: string; label: string }[] {
  const out: { code: string; label: string }[] = [];
  for (const code of matchedCodes ?? []) {
    if (!selected.includes(code)) continue;
    const label =
      taxonomies?.find((t) => t.code === code)?.name ?? needLabel(code);
    if (label && label !== code) out.push({ code, label });
  }
  return out;
}

