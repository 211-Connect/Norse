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

export function ResourceNameComponent({ result, rank }: SearchCardComponentProps) {
  const { t } = useTranslation();
  const name = result.name || t('name_unavailable', { ns: 'page-search' });
  const entry = useResourceCardEntry();
  const setNavFrom = useResultNavFromClick(result);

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
        {rank !== undefined && (
          <span data-testid="result-rank">{rank}. </span>
        )}
        {name}
      </Typography>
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
