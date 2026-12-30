'use client';

import { ArrowUpDown } from 'lucide-react';
import { useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTopLoader } from 'nextjs-toploader';
import { useTranslation } from 'react-i18next';

import type { SortOption } from '@/app/(app)/shared/utils/getSortOption';
import { Label } from '@/app/(app)/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/app/(app)/shared/components/ui/select';
import { useFlag } from '@/app/(app)/shared/hooks/use-flag';
import { historyFromOverlay } from '@/app/(app)/shared/lib/overlay-history';
import { TAP_AREA_BELOW_MD_CLASS } from '@/app/(app)/shared/lib/tap-area';
import { cn } from '@/app/(app)/shared/lib/utils';

import { useSearchResults } from '../context/search-results-context';
import { shownSort, sortLabel, sortOptionValues } from '../utils/sort-options';
import { useMarkRefinement } from '../hooks/useNavFrom';
import { sortHref } from '../utils/sortHref';
import { useReportResultsLoading } from '../v2/results-loading';

const SORT_SELECT_TRIGGER_ID = 'sort-select';
const SORT_SELECT_CONTENT_ID = 'sort-select-content';

export function SortSelect({
  isV2 = false,
  textless = null,
  asList = false,
}: {
  isV2?: boolean;
  textless?: SortOption | null;
  asList?: boolean;
}) {
  const { t } = useTranslation('page-search');
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  useReportResultsLoading(isPending);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Both come from the server-parsed URL so the label matches the order the
  // results were actually returned in, including during SSR.
  const { sort, hasSearchCoordinates } = useSearchResults();
  const currentSort = shownSort(sort, textless);
  const showServiceName = useFlag('showSearchAndResourceServiceName');
  const { start } = useTopLoader();
  const markRefinement = useMarkRefinement();

  const handleSortChange = (value: string) => {
    const href = sortHref(pathname, searchParams, value);
    markRefinement('sort_changed', href);
    const history = historyFromOverlay();
    start();
    startTransition(() => {
      router[history](href);
    });
  };

  const labelKey = isV2 ? 'sort.v2_options' : 'sort.options';
  const sortOptions = sortOptionValues({
    isV2,
    showServiceName,
    hasCoordinates: hasSearchCoordinates,
    textless,
  }).map((value) => ({ value, label: sortLabel(value, isV2) }));

  if (asList) {
    return (
      <fieldset className="flex flex-col gap-1 text-sm">
        <legend className="mb-1 font-semibold">
          {t('sort.label', 'Sort by')}
        </legend>
        {sortOptions.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-2 py-0.5"
          >
            <input
              type="radio"
              name="sort-list"
              className="accent-primary mt-0.5 size-4 shrink-0"
              checked={option.value === currentSort}
              onChange={() => handleSortChange(option.value)}
            />
            {t(`${labelKey}.${option.value}`, option.label)}
          </label>
        ))}
      </fieldset>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Select
        a11yLabel={
          <Label
            htmlFor={SORT_SELECT_TRIGGER_ID}
            className={cn('shrink-0 text-sm font-medium', isV2 && 'sr-only')}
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
          className={cn(
            'h-8 min-w-0',
            isV2
              ? 'border-primary text-primary h-7 w-auto min-w-0 justify-center gap-1 rounded-full bg-white px-2.5 text-xs font-medium [&>svg:last-child]:hidden'
              : 'w-[180px]',
            isV2 && TAP_AREA_BELOW_MD_CLASS,
          )}
        >
          {isV2 && (
            <>
              <ArrowUpDown className="size-4" aria-hidden="true" />
              <span>{t('sort.button', 'Sort')}:</span>
            </>
          )}
          {/* Explicit children: Radix only fills SelectValue from the selected
              item after mount, which leaves the SSR trigger empty. */}
          <SelectValue>
            <span>
              {t(`${labelKey}.${currentSort}`, sortLabel(currentSort, isV2))}
            </span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {sortOptions.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {t(`${labelKey}.${option.value}`, option.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
