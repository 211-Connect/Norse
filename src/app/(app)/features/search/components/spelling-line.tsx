'use client';

import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

import type { V2Changes } from '../v2/v2-contract';
import { RESULTS_NOTE_BOX } from './results-note';

const PHRASE_SLOT = '\u0000';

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
  const phraseIn = (key: string, fallback: string) =>
    t(key, {
      query: PHRASE_SLOT,
      interpolation: { escapeValue: false },
      defaultValue: fallback,
    }).split(PHRASE_SLOT);
  const [shownLead, shownTail] = phraseIn(
    'spelling_corrected',
    'Showing results for {{query}}',
  );
  const [typedLead, typedTail] = phraseIn(
    'spelling_search_typed',
    'Search instead for {{query}}',
  );
  return (
    <div className={RESULTS_NOTE_BOX} data-testid="spelling-line">
      <p role="status" className="text-base">
        {shownLead}
        <Button
          type="button"
          variant="link"
          className="text-primary h-auto min-h-6 p-0 text-left text-base font-bold break-all whitespace-normal underline"
          onClick={() =>
            onChange({
              query: corrected,
              query_label: corrected,
              page: null,
            })
          }
          data-testid="spelling-search-corrected"
        >
          {corrected}
        </Button>
        {shownTail}
      </p>
      <p className="text-muted-foreground text-xs">
        {typedLead}
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-6 p-0 text-left text-xs break-all whitespace-normal underline"
          onClick={() => onChange({ autocorrect: 'off', page: null })}
          data-testid="spelling-search-typed"
        >
          {typed}
        </Button>
        {typedTail}
      </p>
    </div>
  );
}
