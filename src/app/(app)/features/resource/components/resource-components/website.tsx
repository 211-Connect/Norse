'use client';

import { LinkIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '../../../../shared/lib/analytics';
import { ResourceComponentProps } from '../component-registry';
import { Datum } from '../datum';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

export function WebsiteComponent({ resource }: ResourceComponentProps) {
  const { click: trackListingClick } = useListingAnalytics();
  const { t } = useTranslation('page-resource');

  if (!resource.website) {
    return null;
  }

  return (
    <Datum
      icon={LinkIcon}
      url={resource.website}
      urlTarget="_blank"
      title={t('website')}
      labelAs="h3"
      description={resource.website}
      urlAriaLabel={`${t('website')}: ${resource.website}`}
      shouldParseHtml={false}
      onClick={() => {
        const resourceId = resource.id;
        trackEvent(AnalyticsEvent.WebsiteClick, AnalyticsTools.UmamiAndMatomo, {
          resourceId,
        });
        trackListingClick('website_click', resourceId);
      }}
    />
  );
}
