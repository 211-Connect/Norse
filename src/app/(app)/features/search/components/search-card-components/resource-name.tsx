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
import { cn, withOptionalTrailingSlash } from '@/app/(app)/shared/lib/utils';

import { Badge } from '@/app/(app)/shared/components/ui/badge';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useSignedIn } from '@/app/(app)/shared/context/view-mode-provider';
import { Pin } from 'lucide-react';

import { isPinned } from '../card-component-registry';
import { useCompactCard } from './compact-card-context';
import { useResultNavFromClick } from '../../hooks/useNavFrom';
import { SearchCardComponentProps } from './types';
import { useResourceCardEntry } from './use-resource-card-entry';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

export function ResourceNameComponent({
  result,
  rank,
}: SearchCardComponentProps) {
  const { click: trackListingClick } = useListingAnalytics();
  const { t } = useTranslation();
  const name = result.name || t('name_unavailable', { ns: 'page-search' });
  const entry = useResourceCardEntry();
  const setNavFrom = useResultNavFromClick(result, entry);
  const appConfig = useAppConfig();
  const compact = useCompactCard();
  const signedIn = useSignedIn();
  const showPinned = compact && isPinned(result, appConfig);

  const url = withOptionalTrailingSlash(`/search/${result.id}`);

  // On a favorite list page (`currentListId` set) the heart removes the
  // resource from that list, and only the list's owner gets a remove handler
  // (`favorites-section.tsx`). Anyone else viewing a shared list sees no heart.
  const isInFavoriteList = Boolean(result.currentListId);
  const canRemoveFromList =
    isInFavoriteList && Boolean(result.onRemoveFromList);

  return (
    <div
      className={cn(
        'flex flex-row justify-between gap-2',
        appConfig.featureFlags.enableV2Api &&
          'gap-2.5 max-md:[[data-crisis]_&]:flex-wrap',
      )}
    >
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
          trackListingClick('resource_details_click', String(result.id));
        }}
        data-testid="resource-link"
        data-card-title
        className={cn(
          'min-w-0 flex-1 self-center',
          appConfig.featureFlags.enableV2Api &&
            'self-start text-[1.393rem] leading-snug lg:text-[1.215rem] !no-underline hover:!underline focus-visible:!underline',
          appConfig.featureFlags.enableV2Api &&
            compact &&
            !signedIn &&
            'text-[1.5rem] leading-snug lg:text-[1.35rem]',
          appConfig.featureFlags.enableV2Api &&
            'max-md:[[data-crisis]_&]:basis-4/5 max-md:[[data-crisis]_&]:text-lg',
        )}
      >
        {rank !== undefined && (
          <>
            <span
              data-testid="result-rank"
              className="bg-primary/15 text-primary mr-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded px-1 align-text-bottom text-xs font-semibold"
            >
              {rank}
            </span>{' '}
          </>
        )}
        {name}
      </Typography>
      {showPinned && (
        <Badge
          variant="outline"
          className="h-5 shrink-0 gap-1 self-center px-1.5 text-xs max-md:[[data-crisis]_&]:order-last"
          data-testid="pinned-badge"
        >
          {t('pinned', { ns: 'page-search' })}
          <Pin className="size-3" aria-hidden="true" />
        </Badge>
      )}
      <div
        className={cn(
          'flex flex-shrink-0 items-center print:hidden',
          appConfig.featureFlags.enableV2Api && 'items-start',
        )}
      >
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
