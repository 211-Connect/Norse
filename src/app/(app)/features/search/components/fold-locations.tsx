'use client';

import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ResultType } from '@/app/(app)/shared/store/results';

import { milesFrom } from '../utils/fold-miles';

import { FoldToggle, OtherLocationsNote } from './fold-toggle';
import { AddressComponent } from './search-card-components/address';
import { HoursComponent } from './search-card-components/hours';

export function FoldLocations({
  followers,
  searchPoint,
  moreLocations,
}: {
  followers?: readonly ResultType[];
  searchPoint?: readonly number[] | null;
  moreLocations?: boolean;
}) {
  const { t } = useTranslation('page-search');
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (!followers || followers.length === 0) {
    return moreLocations ? <OtherLocationsNote /> : null;
  }

  return (
    <div data-testid="fold-locations">
      <FoldToggle
        count={followers.length}
        open={open}
        listId={listId}
        onToggle={() => setOpen((value) => !value)}
        moreLocations={moreLocations}
      />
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
