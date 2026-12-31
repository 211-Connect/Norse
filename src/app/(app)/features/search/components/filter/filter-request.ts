import type { ActiveFilters } from './types';

export type RequestedFilters = { onUrl: string; filters: ActiveFilters };

export const requestStillOpen = (
  requested: RequestedFilters | null,
  urlKey: string,
): RequestedFilters | null => (requested?.onUrl === urlKey ? requested : null);

const ticked = (filters: ActiveFilters) =>
  JSON.stringify(
    Object.entries(filters).filter(([, values]) => values?.length > 0),
  );

export const isRequestPending = (
  open: RequestedFilters | null,
  urlFilters: ActiveFilters,
) => open !== null && ticked(open.filters) !== ticked(urlFilters);

/** v2 shows a click before the URL has it; v1 waits and locks the options. */
export const filterView = ({
  v2,
  open,
  urlFilters,
  isPending,
}: {
  v2: boolean;
  open: RequestedFilters | null;
  urlFilters: ActiveFilters;
  isPending: boolean;
}) => ({
  activeFilters: v2 && open ? open.filters : urlFilters,
  optionsLocked: !v2 && isPending,
});
