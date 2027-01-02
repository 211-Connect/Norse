'use client';

import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { FittedText } from '@/app/(app)/shared/components/search/fitted-text';
import { Button } from '@/app/(app)/shared/components/ui/button';
import { shownPlaceOf } from '@/app/(app)/shared/lib/shown-place';

import { stateName } from '../../landing-pages/lib/slugs';

import type { V2Changes } from '../v2/v2-contract';
import {
  pickTownChanges,
  placeName,
  redoTownChanges,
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
  if (line.kind === 'replaced') {
    return (
      <div className="w-full min-w-0 text-sm" data-testid="typed-town-line">
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-11 max-w-full justify-start p-0 text-left whitespace-normal md:min-h-9"
          onClick={() => onChange(redoTownChanges())}
          data-testid="typed-town-back"
        >
          {t('typed_town_search_instead', {
            ...values,
            place: line.place,
            defaultValue: 'Search {{place}} instead',
          })}
        </Button>
      </div>
    );
  }
  if (line.kind === 'applied') {
    if (confirmed === line.place) return null;
    const short = line.isAddress
      ? line.place.split(',')[0]
      : placeName({ id: '', name: line.place, state: line.state });
    const full = placeName({
      id: '',
      name: line.place,
      state: line.state && stateName(line.state),
    });
    const savedPlaceLabel = (isArea: boolean) =>
      savedPlace
        ? t('typed_town_use', {
            ...values,
            place: shownPlaceOf(savedPlace, { isArea }),
            defaultValue: 'Use {{place}}',
          })
        : t('typed_town_undo', { defaultValue: 'Do not use this place' });
    const undo = savedPlaceLabel(true);
    return (
      <div
        className="flex w-full min-w-0 flex-wrap items-baseline gap-x-3 text-sm"
        data-testid="typed-town-line"
        data-fit-line
      >
        <p role="status">
          <span className="hidden @max-[27.5rem]:inline">
            {line.isAddress
              ? t('typed_address_searching_short', {
                  ...values,
                  place: short,
                  defaultValue: 'Searching near {{place}}.',
                })
              : t('typed_town_searching_short', {
                  ...values,
                  place: short,
                  defaultValue: 'Searching in {{place}}.',
                })}
          </span>
          <span className="@max-[27.5rem]:hidden">
            {line.isAddress
              ? t('typed_address_searching', {
                  ...values,
                  place: full,
                  defaultValue: "We're searching near {{place}}.",
                })
              : t('typed_town_searching', {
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
          <span className="hidden @max-[27.5rem]:inline">
            {t('typed_town_yes_short', { defaultValue: 'Yes' })}
          </span>
          <span className="@max-[27.5rem]:hidden">
            {t('typed_town_confirm', { defaultValue: "Yes, that's right" })}
          </span>
        </Button>
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-11 max-w-full justify-start p-0 text-left whitespace-normal md:min-h-9"
          title={undo}
          aria-label={undo}
          onClick={() => onChange(undoTownChanges())}
          data-testid="typed-town-undo"
        >
          <FittedText whole={undo} short={savedPlaceLabel(false)} />
        </Button>
      </div>
    );
  }
  return (
    <div className={className} data-testid="typed-town-line">
      <p role="status">
        <Trans
          t={t}
          i18nKey="typed_town_offer"
          defaults="Did you mean <towns/>?"
          components={{
            towns: (
              <OfferedTowns
                places={line.places}
                onPick={(place) => onChange(pickTownChanges(place, correction))}
              />
            ),
          }}
        />
      </p>
    </div>
  );
}

type OfferedPlace = Extract<
  TypedTownLine,
  { places: unknown }
>['places'][number];

function OfferedTowns({
  places,
  onPick,
}: {
  places: readonly OfferedPlace[];
  onPick: (place: OfferedPlace) => void;
}) {
  return (
    <span className="inline-flex flex-wrap gap-x-2 gap-y-1">
      {places.map((place) => (
        <Button
          key={place.id || place.name}
          type="button"
          variant="link"
          className="h-auto p-0"
          onClick={() => onPick(place)}
          data-testid="typed-town-pick"
        >
          {placeName(place)}
        </Button>
      ))}
    </span>
  );
}
