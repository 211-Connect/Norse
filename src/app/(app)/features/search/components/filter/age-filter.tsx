'use client';

import { useCallback, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Input } from '@/app/(app)/shared/components/ui/input';
import { Label } from '@/app/(app)/shared/components/ui/label';
import { useFlag } from '@/app/(app)/shared/hooks/use-flag';
import { cn } from '@/app/(app)/shared/lib/utils';

import { UNSTATED } from '@/app/(app)/features/search/intent';

import { useSearchResultsNavigation } from './use-search-results-navigation';

export const AgeFilter = () => {
  const { t } = useTranslation();
  const v2 = useFlag('enableV2Api');
  const inputId = useId();
  const { isPending, searchParamsObject, updateSearch } =
    useSearchResultsNavigation();
  const currentAge =
    typeof searchParamsObject.age === 'string' ? searchParamsObject.age : '';

  const applyAge = useCallback(
    (value: string) => {
      if (value === currentAge) {
        return;
      }

      const parsed = parseInt(value, 10);

      updateSearch((intent) => ({
        ...intent,
        age:
          !value || isNaN(parsed)
            ? UNSTATED
            : { stated: true, value: Math.min(Math.max(parsed, 0), 200) },
      }));
    },
    [updateSearch, currentAge],
  );

  return (
    <div className="flex items-center gap-2">
      <Label htmlFor={inputId} className="text-sm font-medium">
        {t('age_filter_label', 'Filter by age')}:
      </Label>
      <Input
        key={currentAge}
        id={inputId}
        type="number"
        min={0}
        max={200}
        defaultValue={currentAge}
        className={cn('h-8 text-sm', v2 ? 'w-31.25' : 'min-w-0 flex-1')}
        disabled={isPending}
        onBlur={(e) => applyAge(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </div>
  );
};
