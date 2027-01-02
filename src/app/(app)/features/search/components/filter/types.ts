import { FilterBucket, FiltersMap } from '@/types/search';

export type ActiveFilters = Record<string, string[]>;

export type FacetUiConfig = {
  excludedValues: Map<string, Set<string>>;
  sortModes: Map<string, 'count' | 'name' | 'valueOrder' | 'dayOfWeek'>;
  customValueOrders: Map<string, string[]>;
};

export type FiltersProps = {
  idPrefix: string;
  filters: FiltersMap;
  filterKeys: string[];
  facetUiConfig: FacetUiConfig;
  collapsible?: boolean;
};

export type FilterOptionRowProps = {
  bucket: FilterBucket;
  checkboxId: string;
  countId: string;
  checked: boolean;
  disabled?: boolean;
  /** v1: the whole row is the click target, with a hover and a checked tint. */
  fullRow?: boolean;
  onToggle: (checked: boolean) => void;
  loading?: boolean;
  checkboxRef?: (element: HTMLButtonElement | null) => void;
};

export type FilterGroupProps = {
  idPrefix: string;
  facetKey: string;
  heading: string;
  buckets: FilterBucket[];
  excludedForKey?: Set<string>;
  currentFilters: ActiveFilters;
  disabled?: boolean;
  onToggle: (facetKey: string, value: string, checked: boolean) => void;
  sortMode: 'count' | 'name' | 'valueOrder' | 'dayOfWeek';
  customValueOrder?: string[];
  collapsible?: boolean;
  fullRows?: boolean;
  loading?: boolean;
  readableValues?: string[];
};
