export function searchTermFromUrl({
  query,
  queryLabel,
  queryType,
  v2,
}: {
  query: string;
  queryLabel: string;
  queryType: string;
  v2: boolean;
}): string {
  if (queryLabel) return queryLabel;
  if (!v2) return '';
  return queryType === 'text' || queryType === 'hybrid' || !queryType
    ? query
    : '';
}
