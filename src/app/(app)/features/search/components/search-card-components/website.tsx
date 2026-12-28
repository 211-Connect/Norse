'use client';

import { Link } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '../../../../shared/lib/analytics';
import { Datum } from '../../../resource/components/datum';
import { SearchCardComponentProps } from './types';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

export function WebsiteComponent({ result }: SearchCardComponentProps) {
  const { click: trackListingClick } = useListingAnalytics();
  const v2 = useAppConfig().featureFlags.enableV2Api;
  const { t } = useTranslation('page-resource');

  if (!result.website) {
    return null;
  }

  return (
    <Datum
      key={result.website}
      icon={Link}
      size={v2 ? 'xs' : 'sm'}
      descriptionClassName={
        v2
          ? '![overflow-wrap:anywhere] max-md:inline-flex max-md:min-h-11 max-md:min-w-0 max-md:items-center'
          : undefined
      }
      iconColor="text-primary"
      description={result.website}
      url={result.website}
      urlTarget="_self"
      urlAriaLabel={`${t('website')}: ${result.website}`}
      shouldParseHtml={false}
      withPadding={false}
      className={v2 ? 'max-md:[&_svg]:my-3.5' : undefined}
      onClick={() => {
        const resourceId = String(result.id);
        trackEvent(AnalyticsEvent.WebsiteClick, AnalyticsTools.UmamiAndMatomo, {
          resourceId,
        });
        trackListingClick('website_click', resourceId);
      }}
    />
  );
}
