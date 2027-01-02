'use client';

import { Phone } from 'lucide-react';

import {
  formatPhoneNumber,
  getPhoneHref,
} from '@/app/(app)/shared/utils/phone';

import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '../../../../shared/lib/analytics';
import { Datum } from '../../../resource/components/datum';
import { SearchCardComponentProps } from './types';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

export function PhoneComponent({ result }: SearchCardComponentProps) {
  const { click: trackListingClick } = useListingAnalytics();
  const v2 = useAppConfig().featureFlags.enableV2Api;
  if (!result.phone) {
    return null;
  }

  return (
    <Datum
      key={result.phone}
      icon={Phone}
      size={v2 ? 'xs' : 'sm'}
      descriptionClassName={
        v2
          ? 'max-md:inline-flex max-md:min-h-11 max-md:items-center'
          : undefined
      }
      iconColor="text-primary"
      description={formatPhoneNumber(result.phone)}
      url={getPhoneHref(result.phone)}
      urlTarget="_self"
      shouldParseHtml={false}
      withPadding={false}
      className={v2 ? 'max-md:[&_svg]:my-3.5' : undefined}
      onClick={() => {
        const resourceId = String(result.id);
        trackEvent(AnalyticsEvent.PhoneClick, AnalyticsTools.UmamiAndMatomo, {
          resourceId,
        });
        trackListingClick('phone_click', resourceId);
      }}
    />
  );
}
