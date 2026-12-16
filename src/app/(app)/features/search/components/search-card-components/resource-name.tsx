'use client';

import { useTranslation } from 'react-i18next';

import { AddToFavoritesButton } from '@/app/(app)/shared/components/add-to-favorites-button';
import { RemoveFromFavoriteListButton } from '@/app/(app)/shared/components/remove-from-favorite-list-button';
import { Typography } from '@/app/(app)/shared/components/ui/typography';
import {
  AnalyticsEvent,
  AnalyticsTools,
  setPendingResourceEntry,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';
import { withOptionalTrailingSlash } from '@/app/(app)/shared/lib/utils';

import { useResultNavFromClick } from '../../hooks/useNavFrom';
import { SearchCardComponentProps } from './types';
import { useResourceCardEntry } from './use-resource-card-entry';

export function ResourceNameComponent({ result }: SearchCardComponentProps) {
  const { t } = useTranslation();
  const name = result.name || t('name_unavailable', { ns: 'page-search' });
  const entry = useResourceCardEntry();
  const setNavFrom = useResultNavFromClick(result);

  const url = withOptionalTrailingSlash(`/search/${result.id}`);

  // On a favorite list page (`currentListId` set) the heart removes the
  // resource from that list, and only the list's owner gets a remove handler
  // (`favorites-section.tsx`). Anyone else viewing a shared list sees no heart.
  const isInFavoriteList = Boolean(result.currentListId);
  const canRemoveFromList =
    isInFavoriteList && Boolean(result.onRemoveFromList);

  return (
    <div className="flex flex-row justify-between gap-2">
      <Typography
        variant="heading"
        size="md"
        url={url}
        prefetch={false}
        onClick={(event) => {
          setNavFrom(event);
          setPendingResourceEntry(result.id, entry);
          trackEvent(
            AnalyticsEvent.ResourceDetailsClick,
            AnalyticsTools.Matomo,
            {
              resourceId: String(result.id),
              entry,
            },
          );
        }}
        data-testid="resource-link"
        className="min-w-0 flex-1 self-center"
      >
        {name}
      </Typography>
      <div className="flex flex-shrink-0 items-center print:hidden">
        {canRemoveFromList ? (
          <RemoveFromFavoriteListButton
            serviceAtLocationId={result.id}
            resourceName={name}
            currentListId={result.currentListId!}
            onRemoveFromList={result.onRemoveFromList!}
          />
        ) : isInFavoriteList ? null : (
          <AddToFavoritesButton
            size="icon"
            serviceAtLocationId={result.id}
            resourceName={name}
          />
        )}
      </div>
    </div>
  );
}
