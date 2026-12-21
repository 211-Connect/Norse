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

export function WebsiteComponent({ result }: SearchCardComponentProps) {
  const { t } = useTranslation('page-resource');

  if (!result.website) {
    return null;
  }

  return (
    <Datum
      key={result.website}
      icon={Link}
      iconColor="text-primary"
      description={result.website}
      url={result.website}
      urlTarget="_self"
      urlAriaLabel={`${t('website')}: ${result.website}`}
      shouldParseHtml={false}
      withPadding={false}
      onClick={() => {
        const resourceId = String(result.id);
        trackEvent(AnalyticsEvent.WebsiteClick, AnalyticsTools.UmamiAndMatomo, {
          resourceId,
        });
      }}
    />
  );
}
