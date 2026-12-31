'use client';

import { useAtomValue } from 'jotai';
import { Globe, MapPin } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/app/(app)/shared/components/ui/tooltip';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { Typography } from '@/app/(app)/shared/components/ui/typography';
import {
  distanceBetweenCoordsInMiles,
  formatAddressForDisplay,
} from '@/app/(app)/shared/lib/utils';
import { ResultType } from '@/app/(app)/shared/store/results';
import { userCoordinatesAtom } from '@/app/(app)/shared/store/search';
import { Resource } from '@/types/resource';

import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '../../../../shared/lib/analytics';
import { Datum } from '../datum';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

export function AddressComponent({
  resource,
  withIcon = false,
  searchDistance,
  virtualLabelOnly = false,
}: {
  resource: Resource | ResultType;
  withIcon?: boolean;
  searchDistance?: string;
  virtualLabelOnly?: boolean;
}) {
  const { click: trackListingClick } = useListingAnalytics();
  const { t } = useTranslation('common');
  const coords = useAtomValue(userCoordinatesAtom);
  const { featureFlags } = useAppConfig();

  const address =
    'addresses' in resource
      ? (resource.addresses ?? []).find(({ type }) => type === 'physical')
      : resource.address;

  const distance = useMemo(() => {
    if (!resource.location?.coordinates || (coords?.length ?? 0) !== 2) {
      return null;
    }

    return distanceBetweenCoordsInMiles(
      coords as [number, number],
      resource.location.coordinates as [number, number],
    );
  }, [coords, resource.location?.coordinates]);

  const isVirtual = 'virtual' in resource && resource.virtual === true;
  const shows =
    isVirtual && (!address || (virtualLabelOnly && featureFlags.enableV2Api))
      ? 'virtual'
      : address
        ? 'address'
        : 'none';
  const highlightVirtual = shows === 'virtual' && featureFlags.enableV2Api;

  const addressDisplay =
    typeof address === 'string' ? address : formatAddressForDisplay(address);

  const label = {
    address: addressDisplay,
    virtual: t('search.virtual', { defaultValue: 'Virtual' }),
    none: t('search.address_unavailable'),
  }[shows];

  const AddressElement = withIcon ? (
    <Datum
      icon={highlightVirtual && virtualLabelOnly ? Globe : MapPin}
      description={[label, searchDistance].filter(Boolean).join(' · ')}
      size="sm"
      iconColor="text-primary"
      singleLine={!searchDistance}
      withPadding={false}
      descriptionClassName={highlightVirtual ? 'text-primary' : undefined}
      onClick={() => {
        trackEvent(AnalyticsEvent.DirectionClick, AnalyticsTools.Umami, {
          resourceId: resource.id,
        });
        trackListingClick('direction_click', resource.id);
      }}
    />
  ) : (
    <Typography variant="paragraph" size="md">
      {addressDisplay}
    </Typography>
  );

  if (shows === 'none') {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="w-fit">{AddressElement}</div>
          </TooltipTrigger>
          <TooltipContent className="max-w-64" side="right">
            <p>{t('search.confidential_address')}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  const distanceDisplay = distance
    ? `${distance.toFixed(1)} ${t('search.miles_short')}`
    : null;

  return (
    <div className="flex items-center justify-between gap-1">
      {!withIcon && <h3 className="sr-only">{t('address')}</h3>}
      {AddressElement}
      {!searchDistance && distance && (
        <Typography variant="paragraph" size="sm" className="w-16 text-end">
          {distanceDisplay}
        </Typography>
      )}
    </div>
  );
}
