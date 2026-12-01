export type GroupingSource = { groupV2ByService?: unknown };

export function addGrouping(
  outgoing: URLSearchParams,
  search: GroupingSource | null | undefined,
): void {
  if (search?.groupV2ByService === true) outgoing.set('group_by', 'service');
}
