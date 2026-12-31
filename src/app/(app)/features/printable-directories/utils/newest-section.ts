/** The API numbers a new section last. */
export function newestSection<T extends { order: number }>(
  sections: readonly T[],
): T | undefined {
  return sections.reduce<T | undefined>(
    (newest, section) =>
      !newest || section.order >= newest.order ? section : newest,
    undefined,
  );
}
