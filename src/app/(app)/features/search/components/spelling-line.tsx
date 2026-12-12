'use client';

import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

import type { V2Changes } from '../v2/v2-contract';
import { RESULTS_NOTE_BOX } from './results-note';

export function SpellingLine({
  corrected,
  typed,
  onChange,
}: {
  corrected: string;
  typed: string;
  onChange: (changes: V2Changes) => void;
}) {
  const { t } = useTranslation('page-search');
  const values = { interpolation: { escapeValue: false } };
  return (
    <div className={RESULTS_NOTE_BOX} data-testid="spelling-line">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span role="status">
          {t('spelling_corrected', {
            ...values,
            query: corrected,
            defaultValue: 'Showing results for “{{query}}”.',
          })}
        </span>
        <Button
          type="button"
          variant="link"
          className="h-auto p-0 text-left whitespace-normal break-all"
          onClick={() => onChange({ autocorrect: 'off', page: null })}
          data-testid="spelling-search-typed"
        >
          {t('spelling_search_typed', {
            ...values,
            query: typed,
            defaultValue: 'Search for “{{query}}” instead',
          })}
        </Button>
      </div>
    </div>
  );
}
