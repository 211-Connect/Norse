'use client';

import { ArrowUpDown } from 'lucide-react';
import { useTransition } from 'react';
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
import { useFlag } from '@/app/(app)/shared/hooks/use-flag';
import { TAP_AREA_BELOW_MD_CLASS } from '@/app/(app)/shared/lib/tap-area';
import { cn } from '@/app/(app)/shared/lib/utils';

import { useSearchResults } from '../context/search-results-context';
import { sortLabel, sortOptionValues } from '../utils/sort-options';
import { useMarkRefinement } from '../hooks/useNavFrom';
import { sortHref } from '../utils/sortHref';
import { useReportResultsLoading } from '../v2/results-loading';

const SORT_SELECT_TRIGGER_ID = 'sort-select';
const SORT_SELECT_CONTENT_ID = 'sort-select-content';

export function SortSelect({ isV2 = false }: { isV2?: boolean }) {
  const { t } = useTranslation('page-search');
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  useReportResultsLoading(isPending);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Both come from the server-parsed URL so the label matches the order the
  // results were actually returned in, including during SSR.
  const { sort: currentSort, hasSearchCoordinates } = useSearchResults();
  const showServiceName = useFlag('showSearchAndResourceServiceName');
  const { start } = useTopLoader();
  const markRefinement = useMarkRefinement();

  const handleSortChange = (value: string) => {
    const href = sortHref(pathname, searchParams, value);
    markRefinement('refine', href);
    start();
    startTransition(() => {
      router.push(href);
    });
  };

  const labelKey = isV2 ? 'sort.v2_options' : 'sort.options';
  const sortOptions = sortOptionValues({
    isV2,
    showServiceName,
    hasCoordinates: hasSearchCoordinates,
  }).map((value) => ({ value, label: sortLabel(value, isV2) }));

  return (
    <div className="flex items-center gap-2">
      <Select
        a11yLabel={
          <Label
            htmlFor={SORT_SELECT_TRIGGER_ID}
            className={cn('text-sm font-medium', isV2 && 'sr-only')}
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
            'h-8 bg-white',
            isV2
              ? cn(
                  'border-input w-auto min-w-0 justify-center gap-1 px-3 text-xs shadow-xs [&>svg:last-child]:hidden',
                  'max-md:size-9 max-md:p-0',
                  TAP_AREA_BELOW_MD_CLASS,
                )
              : 'w-[180px]',
          )}
        >
          {isV2 && <ArrowUpDown className="size-4" aria-hidden="true" />}
          {/* Explicit children: Radix only fills SelectValue from the selected
              item after mount, which leaves the SSR trigger empty. */}
          <SelectValue>
            {isV2 ? (
              <>
                <span className="max-md:sr-only">
                  {t('sort.button', 'Sort')}
                </span>
                <span className="sr-only">
                  :{' '}
                  {t(
                    `${labelKey}.${currentSort}`,
                    sortLabel(currentSort, isV2),
                  )}
                </span>
              </>
            ) : (
              <span>
                {t(`${labelKey}.${currentSort}`, sortLabel(currentSort, isV2))}
              </span>
            )}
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
