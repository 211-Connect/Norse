'use client';

import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ResultType } from '@/app/(app)/shared/store/results';

import { cn } from '@/app/(app)/shared/lib/utils';

import { isSamePlace, milesFrom } from '../utils/fold-miles';

import { FoldToggle } from './fold-toggle';
import { AddressComponent } from './search-card-components/address';
import { HoursComponent } from './search-card-components/hours';

export function FoldLocations({
  followers,
  address,
  searchPoint,
  moreLocations,
  children,
}: {
  followers?: readonly ResultType[];
  address?: ResultType['address'];
  searchPoint?: readonly number[] | null;
  moreLocations?: boolean;
  children: (toggle: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation('page-search');
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (!followers || followers.length === 0) return children(null);

  return (
    <>
      {children(
        <div data-testid="fold-locations">
          <FoldToggle
            count={followers.length}
            open={open}
            listId={listId}
            onToggle={() => setOpen((value) => !value)}
            moreLocations={moreLocations}
            samePlace={isSamePlace(address, followers)}
          />
        </div>,
      )}
      <ul
        id={listId}
        hidden={!open}
        className={cn(
          'ml-4 flex flex-col gap-2 border-l-2 pl-3 md:ml-6',
          !open && 'hidden',
        )}
        data-testid="fold-rows"
      >
        {followers.map((follower) => {
          const miles = milesFrom(searchPoint, follower);
          return (
            <li
              key={follower._id}
              id={follower._id}
              className="bg-card flex flex-col gap-1 rounded-lg border p-3"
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
    </>
  );
}
