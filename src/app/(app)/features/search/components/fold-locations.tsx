'use client';

import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import type { ResultType } from '@/app/(app)/shared/store/results';

import { milesFrom } from '../utils/fold-miles';

import { AddressComponent } from './search-card-components/address';
import { HoursComponent } from './search-card-components/hours';

export function FoldLocations({
  followers,
  searchPoint,
}: {
  followers?: readonly ResultType[];
  searchPoint?: readonly number[] | null;
}) {
  const { t } = useTranslation('page-search');
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (!followers || followers.length === 0) return null;

  return (
    <div data-testid="fold-locations">
      <Button
        type="button"
        variant="link"
        className="h-auto p-0 text-sm font-medium"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
      >
        {open
          ? t('fold_hide', { defaultValue: 'Hide other locations' })
          : t('fold_show_more', {
              count: followers.length,
              defaultValue: 'Show {{count}} more locations',
            })}
      </Button>
      <ul
        id={listId}
        hidden={!open}
        className="mt-2 flex flex-col gap-3"
        data-testid="fold-rows"
      >
        {followers.map((follower) => {
          const miles = milesFrom(searchPoint, follower);
          return (
            <li
              key={follower._id}
              id={follower._id}
              className="flex flex-col gap-1 border-t pt-2"
              data-testid="fold-row"
            >
              <AddressComponent result={follower} />
              {miles !== undefined && (
                <p className="text-muted-foreground text-sm">
                  {t('fold_miles', {
                    miles: miles.toFixed(1),
                    defaultValue: '{{miles}} mi',
                  })}
                </p>
              )}
              <HoursComponent result={follower} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
