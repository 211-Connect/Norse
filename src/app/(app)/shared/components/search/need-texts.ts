export const DEFAULT_NEED_TITLE = 'What do you need help with?';
export const DEFAULT_NEED_PLACEHOLDER =
  'For example: I think I will run out of food this week.';

export function needBoxTexts(
  texts: { title?: string; queryInputPlaceholder?: string } | undefined,
): { title: string; placeholder: string } {
  return {
    title: texts?.title?.trim() || DEFAULT_NEED_TITLE,
    placeholder:
      texts?.queryInputPlaceholder?.trim() || DEFAULT_NEED_PLACEHOLDER,
  };
}
