export const SUGGESTION_MAX_WORDS = 3;

type Suggestion = {
  value: string;
  query?: string;
  queryType?: string;
  organizationId?: string;
};

const searchesMoreThanItsText = (option: Suggestion) =>
  !!option.organizationId ||
  (option.queryType === 'taxonomy' && !!option.query);

export function suggestionsForTyped<T extends Suggestion>(
  options: T[],
  typedText: string,
): T[] {
  const typed = typedText.trim().toLowerCase();
  if (!typed) return [];
  return options.filter(
    (option) =>
      option.value.toLowerCase() !== typed || searchesMoreThanItsText(option),
  );
}
