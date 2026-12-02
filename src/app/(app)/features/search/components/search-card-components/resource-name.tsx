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
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import {
  cardDistanceLabel,
  pointFromCoordsParam,
  pointFromLocation,
} from '../../v2/card-distance';
import { useV2Url } from '../../v2/use-v2-search';

import { SearchCardComponentProps } from './types';
import { useResourceCardEntry } from './use-resource-card-entry';

export function ResourceNameComponent({ result }: SearchCardComponentProps) {
  const { t } = useTranslation();
  const name = result.name || t('name_unavailable', { ns: 'page-search' });
  const entry = useResourceCardEntry();
  const v2On = useAppConfig().featureFlags.enableV2Api === true;
  const { params } = useV2Url();
  const distance = v2On
    ? cardDistanceLabel(
        pointFromCoordsParam(params.get('coords')),
        pointFromLocation(result.location),
        t('search.miles_short', { ns: 'common' }),
      )
    : null;

  const url = withOptionalTrailingSlash(`/search/${result.id}`);

  // Render RemoveFromFavoriteListButton when viewing a specific favorite list
  const isInFavoriteListContext = Boolean(
    result.currentListId && result.onRemoveFromList,
  );

  return (
    <div className="flex flex-row justify-between gap-2">
      <Typography
        variant="heading"
        size="md"
        url={url}
        prefetch={false}
        onClick={() => {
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
      {distance && (
        <span
          className="text-muted-foreground flex-shrink-0 self-center text-sm whitespace-nowrap"
          data-testid="card-distance"
        >
          {distance}
        </span>
      )}
      <div className="flex flex-shrink-0 items-center print:hidden">
        {isInFavoriteListContext ? (
          <RemoveFromFavoriteListButton
            serviceAtLocationId={result.id}
            resourceName={name}
            currentListId={result.currentListId!}
            onRemoveFromList={result.onRemoveFromList!}
          />
        ) : (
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
