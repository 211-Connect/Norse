'use client';

import { useTranslation } from 'react-i18next';

import { Badge } from '@/app/(app)/shared/components/ui/badge';
import { Checkbox } from '@/app/(app)/shared/components/ui/checkbox';
import { cn } from '@/app/(app)/shared/lib/utils';

import { FilterOptionRowProps } from './types';

export function FilterOptionRow({
  bucket,
  checkboxId,
  countId,
  checked,
  disabled,
  fullRow = false,
  onToggle,
  loading = false,
  checkboxRef,
}: FilterOptionRowProps) {
  const { t } = useTranslation();

  const count = (
    <span id={countId}>
      <span aria-hidden="true">{bucket.doc_count}</span>
      <span className="sr-only">
        {t('filter_results_count', {
          ns: 'common',
          count: bucket.doc_count,
        })}
      </span>
    </span>
  );

  const placeholder =
    loading &&
    'bg-primary/10 animate-pulse rounded-md text-transparent motion-reduce:animate-none';

  if (fullRow) {
    return (
      <label
        htmlFor={checkboxId}
        className={cn(
          '-mx-2 flex min-h-8 items-center gap-2 rounded-md px-2 py-1 text-sm transition-colors',
          disabled ? 'cursor-not-allowed' : 'hover:bg-primary/5 cursor-pointer',
          checked && 'bg-primary/5 font-medium',
        )}
      >
        <Checkbox
          ref={checkboxRef}
          aria-label={bucket.display}
          aria-describedby={countId}
          id={checkboxId}
          disabled={disabled}
          checked={checked}
          onCheckedChange={(nextChecked) => onToggle(!!nextChecked)}
        />
        <span className="min-w-0 flex-1 break-words">{bucket.display}</span>
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {count}
        </span>
      </label>
    );
  }

  return (
    <div className="flex items-center justify-between">
      <label className="flex items-center gap-2 text-sm" htmlFor={checkboxId}>
        <Checkbox
          ref={checkboxRef}
          aria-describedby={countId}
          id={checkboxId}
          disabled={disabled}
          checked={checked}
          onCheckedChange={(nextChecked) => onToggle(!!nextChecked)}
        />
        <span className={cn(placeholder)} data-loading={loading || undefined}>
          {bucket.display}
        </span>
      </label>
      <Badge
        className={cn('bg-[rgba(0,0,0,0.03)]', placeholder)}
        variant="outline"
      >
        {count}
      </Badge>
    </div>
  );
}
