import { AutocompleteOption, IndexedAutocompleteOption } from './types';

const IDENTITY = [
  'group',
  'value',
  'query',
  'queryType',
  'organizationId',
  'href',
] as const satisfies readonly (keyof AutocompleteOption)[];

const isSameOption = (a: AutocompleteOption, b: AutocompleteOption) =>
  IDENTITY.every((key) => a[key] === b[key]);

/**
 * Where the highlighted option stands in the current list, -1 when it left.
 * A row that listed more options hands its highlight to the first of them.
 */
export function highlightedIndex(
  options: IndexedAutocompleteOption[],
  highlighted: IndexedAutocompleteOption | null,
): number {
  if (!highlighted) return -1;
  const atSamePlace = options[highlighted.index];
  if (atSamePlace && isSameOption(atSamePlace, highlighted)) {
    return highlighted.index;
  }
  const index = options.findIndex((option) =>
    isSameOption(option, highlighted),
  );
  return index === -1 && highlighted.showMore && options[highlighted.index]
    ? highlighted.index
    : index;
}
