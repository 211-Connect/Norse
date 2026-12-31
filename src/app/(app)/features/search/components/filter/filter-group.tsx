'use client';

import { ChevronDown } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { HEADER_ID } from '@/app/(app)/shared/lib/constants';
import { cn } from '@/app/(app)/shared/lib/utils';

import { MAX_VISIBLE_FILTERS } from './constants';
import {
  getRenderableBuckets,
  sanitizeFacetKey,
  sortBucketsByCustomValueOrder,
  sortBucketsByDayOfWeek,
  sortBucketsByDisplayName,
} from './filter-utils';
import { FilterOptionRow } from './filter-option-row';
import { FilterGroupProps } from './types';

export const startsOpen = (picked?: readonly string[]): boolean =>
  (picked?.length ?? 0) > 0;

export function FilterGroup({
  idPrefix,
  facetKey,
  heading,
  buckets,
  excludedForKey,
  currentFilters,
  disabled,
  onToggle,
  loading = false,
  readableValues = [],
  sortMode,
  customValueOrder,
  collapsible = false,
  fullRows = false,
}: FilterGroupProps) {
  const { t } = useTranslation();
  const listClassName = cn('flex flex-col', fullRows ? 'gap-0.5' : 'gap-2');
  const [isExpanded, setIsExpanded] = useState(false);
  const [isOpen, setIsOpen] = useState(
    () => !collapsible || startsOpen(currentFilters[facetKey]),
  );
  const expandButtonRef = useRef<HTMLButtonElement | null>(null);
  const firstHiddenFilterRef = useRef<HTMLButtonElement | null>(null);

  const sanitizedKey = useMemo(() => sanitizeFacetKey(facetKey), [facetKey]);

  const renderableBuckets = useMemo(
    () => getRenderableBuckets(buckets, excludedForKey),
    [buckets, excludedForKey],
  );

  const sortedBuckets = useMemo(() => {
    if (sortMode === 'name') {
      return sortBucketsByDisplayName(renderableBuckets);
    }

    if (sortMode === 'valueOrder') {
      return sortBucketsByCustomValueOrder(renderableBuckets, customValueOrder);
    }

    if (sortMode === 'dayOfWeek') {
      return sortBucketsByDayOfWeek(renderableBuckets);
    }

    return renderableBuckets;
  }, [customValueOrder, renderableBuckets, sortMode]);

  const visibleBuckets = sortedBuckets.slice(0, MAX_VISIBLE_FILTERS);
  const hiddenBuckets = sortedBuckets.slice(MAX_VISIBLE_FILTERS);
  const expandedListId = `filter-group-options-${sanitizedKey}`;
  const groupBodyId = `${idPrefix}-filter-body-${sanitizedKey}`;
  const checkboxIdBase = `${idPrefix}-filter-${sanitizedKey}`;

  const toggleExpanded = useCallback((expanded: boolean) => {
    setIsExpanded(expanded);

    window.requestAnimationFrame(() => {
      if (expanded) {
        firstHiddenFilterRef.current?.focus();
        firstHiddenFilterRef.current?.scrollIntoView({
          block: 'nearest',
        });
        return;
      }

      expandButtonRef.current?.focus({ preventScroll: true });
      const element = expandButtonRef.current;

      if (element) {
        const header = document.getElementById(HEADER_ID);
        const headerHeight = header?.offsetHeight ?? 0;
        const rect = element.getBoundingClientRect();

        if (rect.top < headerHeight + 8) {
          window.scrollBy({
            top: rect.top - headerHeight - 8,
            behavior: 'smooth',
          });
        }
      }
    });
  }, []);

  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="sr-only">{heading}</legend>
      {collapsible ? (
        <h3 className="text-sm font-medium">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 py-1 text-left font-medium"
            aria-expanded={isOpen}
            aria-controls={groupBodyId}
            onClick={() => setIsOpen((open) => !open)}
            data-testid="filter-group-toggle"
          >
            <span>
              {heading}{' '}
              <span
                className="text-muted-foreground font-normal"
                data-testid="filter-group-count"
              >
                ({renderableBuckets.length})
              </span>
            </span>
            <ChevronDown
              className={cn(
                'size-4 shrink-0 transition-transform motion-reduce:transition-none',
                isOpen && 'rotate-180',
              )}
              aria-hidden="true"
            />
          </button>
        </h3>
      ) : (
        <h3 className={fullRows ? 'text-sm font-semibold' : 'font-medium'}>
          {heading}
        </h3>
      )}
      <div id={groupBodyId} className={cn(listClassName, !isOpen && 'hidden')}>
        {visibleBuckets.map((bucket, index) => (
          <FilterOptionRow
            key={bucket.key}
            bucket={bucket}
            checkboxId={`${checkboxIdBase}-${index}`}
            countId={`${idPrefix}-filter-count-${sanitizedKey}-${index}`}
            checked={currentFilters[facetKey]?.includes(bucket.key) ?? false}
            disabled={disabled}
            fullRow={fullRows}
            loading={loading && !readableValues.includes(bucket.key)}
            onToggle={(checked) => onToggle(facetKey, bucket.key, checked)}
          />
        ))}

        {hiddenBuckets.length > 0 && isExpanded && (
          <div id={expandedListId} className={listClassName}>
            {hiddenBuckets.map((bucket, index) => {
              const hiddenIndex = visibleBuckets.length + index;

              return (
                <FilterOptionRow
                  key={bucket.key}
                  bucket={bucket}
                  checkboxId={`${checkboxIdBase}-${hiddenIndex}`}
                  countId={`${idPrefix}-filter-count-${sanitizedKey}-${hiddenIndex}`}
                  checked={
                    currentFilters[facetKey]?.includes(bucket.key) ?? false
                  }
                  disabled={disabled}
                  fullRow={fullRows}
                  loading={loading && !readableValues.includes(bucket.key)}
                  onToggle={(checked) =>
                    onToggle(facetKey, bucket.key, checked)
                  }
                  checkboxRef={(element) => {
                    if (index === 0) {
                      firstHiddenFilterRef.current = element;
                    }
                  }}
                />
              );
            })}
          </div>
        )}

        {renderableBuckets.length > MAX_VISIBLE_FILTERS && (
          <Button
            ref={expandButtonRef}
            variant="link"
            size="sm"
            className="w-fit px-0"
            aria-controls={expandedListId}
            aria-expanded={isExpanded}
            onClick={() => toggleExpanded(!isExpanded)}
          >
            {isExpanded
              ? t('search.show_less', { ns: 'common' })
              : t('search.show_all', {
                  ns: 'common',
                  count: renderableBuckets.length,
                })}
          </Button>
        )}
      </div>
    </fieldset>
  );
}
