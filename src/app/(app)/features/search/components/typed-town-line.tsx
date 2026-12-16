'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { cn } from '@/app/(app)/shared/lib/utils';

import type { V2Changes } from '../v2/v2-contract';
import {
  pickTownChanges,
  placeName,
  type TypedTownLine,
  undoTownChanges,
} from '../v2/v2-typed-town';

export function TypedTownLineView({
  line,
  savedPlace,
  onChange,
  className,
}: {
  line: TypedTownLine;
  savedPlace?: string | null;
  onChange: (changes: V2Changes) => void;
  className?: string;
}) {
  const { t } = useTranslation('page-search');
  const [confirmed, setConfirmed] = useState<string>();
  const values = { interpolation: { escapeValue: false } };
  if (line.kind === 'applied') {
    if (confirmed === line.place) return null;
    return (
      <div
        className={cn('border-primary/30 rounded-lg border p-3', className)}
        data-testid="typed-town-line"
      >
        <p role="status">
          {t('typed_town_applied', {
            ...values,
            place: line.place,
            defaultValue: 'We used {{place}} from your search.',
          })}
        </p>
        <div className="mt-2 flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-11 whitespace-normal md:min-h-9"
            onClick={() => setConfirmed(line.place)}
            data-testid="typed-town-confirm"
          >
            {t('typed_town_confirm', { defaultValue: 'Yes, that is right' })}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-11 whitespace-normal md:min-h-9"
            onClick={() => onChange(undoTownChanges())}
            data-testid="typed-town-undo"
          >
            {savedPlace
              ? t('typed_town_undo_saved', {
                  ...values,
                  place: savedPlace,
                  defaultValue: 'Use {{place}} instead',
                })
              : t('typed_town_undo', {
                  defaultValue: 'Do not use this place',
                })}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className={className} data-testid="typed-town-line">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span role="status">
          {t('typed_town_offer', { defaultValue: 'Did you mean' })}
        </span>
        {line.places.map((place) => (
          <Button
            key={place.id}
            type="button"
            variant="link"
            className="h-auto p-0"
            onClick={() => onChange(pickTownChanges(place))}
            data-testid="typed-town-pick"
          >
            {placeName(place)}
          </Button>
        ))}
      </div>
    </div>
  );
}
