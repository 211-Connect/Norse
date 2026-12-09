'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTopLoader } from 'nextjs-toploader';
import { useTranslation } from 'react-i18next';

import { Label } from '@/app/(app)/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/app/(app)/shared/components/ui/select';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { SortOption } from '@/app/(app)/shared/utils/getSortOption';

import { useSearchResults } from '../context/search-results-context';
import { useMarkRefinement } from '../hooks/useNavFrom';
import { sortHref } from '../utils/sortHref';

const SORT_LABEL: Record<SortOption, string> = {
  relevance: 'Most Relevant',
  name: 'Resource Name',
  organization: 'Provider Name',
  distance: 'Nearest First',
};

const SORT_SELECT_TRIGGER_ID = 'sort-select';
const SORT_SELECT_CONTENT_ID = 'sort-select-content';

export function SortSelect() {
  const { t } = useTranslation('page-search');
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Both come from the server-parsed URL so the label matches the order the
  // results were actually returned in, including during SSR.
  const { sort: currentSort, hasSearchCoordinates } = useSearchResults();
  const providerNameSort = useAppConfig().search.providerNameSort;
  const { start } = useTopLoader();
  const markRefinement = useMarkRefinement();

  const handleSortChange = (value: string) => {
    const href = sortHref(pathname, searchParams, value);
    markRefinement('refine', href);
    start();
    router.push(href);
  };

  const sortOptions = [
    { value: 'relevance', label: SORT_LABEL.relevance },
    { value: 'name', label: SORT_LABEL.name },
    ...(providerNameSort
      ? [{ value: 'organization', label: SORT_LABEL.organization }]
      : []),
    ...(hasSearchCoordinates
      ? [{ value: 'distance', label: SORT_LABEL.distance }]
      : []),
  ];

  return (
    <div className="flex items-center gap-2">
      <Select
        a11yLabel={
          <Label
            htmlFor={SORT_SELECT_TRIGGER_ID}
            className="text-sm font-medium"
          >
            {t('sort.label', 'Sort by')}:
          </Label>
        }
        contentId={SORT_SELECT_CONTENT_ID}
        onValueChange={handleSortChange}
        value={currentSort}
      >
        <SelectTrigger
          id={SORT_SELECT_TRIGGER_ID}
          className="h-8 w-[180px] bg-white"
        >
          {/* Explicit children: Radix only fills SelectValue from the selected
              item after mount, which leaves the SSR trigger empty. */}
          <SelectValue>
            {t(`sort.options.${currentSort}`, SORT_LABEL[currentSort])}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {sortOptions.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {t(`sort.options.${option.value}`, option.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
