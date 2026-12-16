export const resultRank = (
  page: number,
  pageSize: number,
  index: number,
): number => (Math.max(page, 1) - 1) * Math.max(pageSize, 0) + index + 1;
