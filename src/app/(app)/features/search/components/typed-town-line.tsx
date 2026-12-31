'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

import { stateName } from '../../landing-pages/lib/slugs';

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
  correction,
  onChange,
  className,
}: {
  line: TypedTownLine;
  savedPlace?: string | null;
  correction?: string;
  onChange: (changes: V2Changes) => void;
  className?: string;
}) {
  const { t } = useTranslation('page-search');
  const [confirmed, setConfirmed] = useState<string>();
  const values = { interpolation: { escapeValue: false } };
  if (line.kind === 'applied') {
    if (confirmed === line.place) return null;
    const short = placeName({ id: '', name: line.place, state: line.state });
    const full = placeName({
      id: '',
      name: line.place,
      state: line.state && stateName(line.state),
    });
    const undo = savedPlace
      ? t('typed_town_use', {
          ...values,
          place: savedPlace,
          defaultValue: 'Use {{place}}',
        })
      : t('typed_town_undo', { defaultValue: 'Do not use this place' });
    return (
      <div
        className="flex w-full min-w-0 items-baseline gap-x-2 text-sm whitespace-nowrap md:gap-x-3"
        data-testid="typed-town-line"
      >
        <p role="status" className="shrink-0 whitespace-nowrap">
          <span className="md:hidden">
            {t('typed_town_searching_short', {
              ...values,
              place: short,
              defaultValue: 'Searching in {{place}}.',
            })}
          </span>
          <span className="hidden md:inline">
            {t('typed_town_searching', {
              ...values,
              place: full,
              defaultValue: "We're searching in {{place}}.",
            })}
          </span>
        </p>
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-11 shrink-0 p-0 md:min-h-9"
          onClick={() => setConfirmed(line.place)}
          data-testid="typed-town-confirm"
        >
          <span className="md:hidden">
            {t('typed_town_yes_short', { defaultValue: 'Yes' })}
          </span>
          <span className="hidden md:inline">
            {t('typed_town_confirm', { defaultValue: "Yes, that's right" })}
          </span>
        </Button>
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-11 min-w-0 shrink justify-start p-0 md:min-h-9"
          title={undo}
          onClick={() => onChange(undoTownChanges())}
          data-testid="typed-town-undo"
        >
          <span className="truncate">{undo}</span>
        </Button>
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
            onClick={() => onChange(pickTownChanges(place, correction))}
            data-testid="typed-town-pick"
          >
            {placeName(place)}
          </Button>
        ))}
      </div>
    </div>
  );
}
