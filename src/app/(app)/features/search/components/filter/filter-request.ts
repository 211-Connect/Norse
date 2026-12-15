import type { ActiveFilters } from './types';

export type RequestedFilters = { onUrl: string; filters: ActiveFilters };

export const requestStillOpen = (
  requested: RequestedFilters | null,
  urlKey: string,
): RequestedFilters | null => (requested?.onUrl === urlKey ? requested : null);
