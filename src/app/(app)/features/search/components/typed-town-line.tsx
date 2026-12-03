'use client';

import { useTranslation } from 'react-i18next';

import {
  Alert,
  AlertDescription,
} from '@/app/(app)/shared/components/ui/alert';
import { Button } from '@/app/(app)/shared/components/ui/button';

import type { V2Changes, V2LocationRegion } from '../v2/v2-contract';
import {
  pickTownChanges,
  type TypedTownLine,
  undoTownChanges,
} from '../v2/v2-typed-town';

export function TypedTownLineView({
  line,
  savedPlace,
  onChange,
}: {
  line: TypedTownLine;
  savedPlace?: string | null;
  onChange: (changes: V2Changes) => void;
}) {
  const { t } = useTranslation('page-search');
  const name = (place: V2LocationRegion) =>
    place.state && !place.name.includes(place.state)
      ? `${place.name}, ${place.state}`
      : place.name;

  return (
    <Alert data-testid="typed-town-line">
      <AlertDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {line.kind === 'applied' ? (
          <>
            <span role="status">
              {t('typed_town_applied', {
                place: line.place,
                interpolation: { escapeValue: false },
                defaultValue: 'Showing results in {{place}} from your search.',
              })}
            </span>
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              onClick={() => onChange(undoTownChanges())}
              data-testid="typed-town-undo"
            >
              {savedPlace
                ? t('typed_town_undo_saved', {
                    place: savedPlace,
                    interpolation: { escapeValue: false },
                    defaultValue: 'Search near {{place}} instead',
                  })
                : t('typed_town_undo', {
                    defaultValue: 'Do not use this place',
                  })}
            </Button>
          </>
        ) : (
          <>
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
                {name(place)}
              </Button>
            ))}
          </>
        )}
      </AlertDescription>
    </Alert>
  );
}
