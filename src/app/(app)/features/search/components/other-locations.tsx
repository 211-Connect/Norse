'use client';

import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ResultType } from '@/app/(app)/shared/store/results';

import { cn } from '@/app/(app)/shared/lib/utils';

import { useMapCardLink } from '../hooks/useMapCardLink';
import { isSamePlace, milesFrom } from '../utils/fold-miles';

import { FoldToggle } from './fold-toggle';
import { AddressComponent } from './search-card-components/address';
import { HoursComponent } from './search-card-components/hours';

export function OtherLocations({
  followers,
  address,
  searchPoint,
  children,
}: {
  followers?: readonly ResultType[];
  address?: ResultType['address'];
  searchPoint?: readonly number[] | null;
  children: (toggle: ReactNode) => ReactNode;
}) {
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
        {followers.map((follower) => (
          <FoldRow
            key={follower._id}
            follower={follower}
            miles={milesFrom(searchPoint, follower)}
          />
        ))}
      </ul>
    </>
  );
}

function FoldRow({
  follower,
  miles,
}: {
  follower: ResultType;
  miles: number | undefined;
}) {
  const { t } = useTranslation('page-search');
  const mapLink = useMapCardLink(follower._id);
  return (
    <li
      id={follower._id}
      {...mapLink}
      tabIndex={mapLink.onFocus ? 0 : undefined}
      className="bg-card flex flex-col gap-1 rounded-lg border p-3"
      data-testid="fold-row"
    >
      <AddressComponent result={follower} virtualLabelOnly={false} />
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
}
