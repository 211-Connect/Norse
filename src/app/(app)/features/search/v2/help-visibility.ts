export const HELP_MIN_RESULTS = 4;

export function helpControlHidden(input: {
  resultCount: number;
  refineRect: { top: number; bottom: number } | null;
  viewportHeight: number;
}): boolean {
  if (input.resultCount < HELP_MIN_RESULTS) return true;
  const { refineRect: rect, viewportHeight } = input;
  return Boolean(rect && rect.bottom > 0 && rect.top < viewportHeight);
}
