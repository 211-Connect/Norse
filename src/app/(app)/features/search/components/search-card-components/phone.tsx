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
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

export function PhoneComponent({ result }: SearchCardComponentProps) {
  const { click: trackListingClick } = useListingAnalytics();
  if (!result.phone) {
    return null;
  }

  return (
    <Datum
      key={result.phone}
      icon={Phone}
      iconColor="text-primary"
      description={formatPhoneNumber(result.phone)}
      url={getPhoneHref(result.phone)}
      urlTarget="_self"
      shouldParseHtml={false}
      withPadding={false}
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
