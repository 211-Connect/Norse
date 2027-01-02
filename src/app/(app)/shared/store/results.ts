import { atom } from 'jotai';

import { FacetWithTranslation, Location, Taxonomy } from '@/types/resource';

export type ResultType = {
  _id: string;
  id: string;
  serviceId?: string;
  alert: string | null;
  alertStartDate: string | null;
  address: string;
  summary: string;
  description: string;
  location: Location | null;
  /** v2 area search: miles from the service's map point to the area's outline. */
  distanceMiles?: number;
  name: string;
  locationName: string | null;
  organizationAlternateName: string | null;
  phone: string;
  attribution: string | null;
  priority: number;
  serviceName: string;
  website: string | null;
  email?: string | null;
  taxonomies: Taxonomy[] | null;
  facets: FacetWithTranslation[] | null | undefined;
  attributeValues: Record<string, string>;
  eligibility: string | null;
  applicationProcess: string | null;
  hours: string | null;
  /** v2 folded results only: the other locations of this service on this page. */
  followers?: ResultType[];
  groupKey?: string;
  virtual?: boolean;
  currentListId?: string;
  onRemoveFromList?: (listId: string, favoriteId: string) => void;
};

// Search results themselves are request data, not client state: they live in
// `SearchResultsProvider` (features/search/context/search-results-context.tsx).
export const filtersOpenAtom = atom(false);

export const resultsViewAtom = atom<'list' | 'map'>('list');
