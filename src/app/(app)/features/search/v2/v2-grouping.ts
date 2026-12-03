export type GroupingSource = { groupV2ByService?: unknown };

export function addGrouping(
  outgoing: URLSearchParams,
  search: GroupingSource | null | undefined,
): void {
  outgoing.set(
    'group_by',
    search?.groupV2ByService === false ? 'location' : 'service',
  );
}
