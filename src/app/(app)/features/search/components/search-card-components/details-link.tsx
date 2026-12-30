'use client';

import { useTranslation } from 'react-i18next';

import { Link } from '@/app/(app)/shared/components/link';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import {
  AnalyticsEvent,
  AnalyticsTools,
  setPendingResourceEntry,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';
import type { ResultType } from '@/app/(app)/shared/store/results';

import { useResultNavFromClick } from '../../hooks/useNavFrom';
import { useResourceCardEntry } from './use-resource-card-entry';
import { useListingAnalytics } from '@/app/(app)/shared/context/listing-analytics-context';

/** A result's link to its resource page, as its card offers it. */
export function DetailsLink({
  result,
  className,
  onNavigate,
  text: label,
}: {
  result: Pick<ResultType, '_id' | 'id' | 'name'>;
  className?: string;
  onNavigate?: () => void;
  text?: string;
}) {
  const { click: trackListingClick } = useListingAnalytics();
  const { t } = useTranslation('common');
  const appConfig = useAppConfig();
  const entry = useResourceCardEntry();
  const setNavFrom = useResultNavFromClick(result, entry);
  const text =
    label ||
    appConfig.search.texts?.viewDetailsText ||
    t('call_to_action.view_details');

  return (
    <Link
      className={className}
      href={`/search/${result.id}`}
      onClick={(event) => {
        onNavigate?.();
        setNavFrom(event);
        setPendingResourceEntry(result.id, entry);
        trackEvent(AnalyticsEvent.ResourceDetailsClick, AnalyticsTools.Matomo, {
          resourceId: String(result.id),
          entry,
        });
        trackListingClick('resource_details_click', String(result.id));
      }}
      aria-label={`${text}: ${result.name}`}
      prefetch={false}
    >
      {text}
    </Link>
  );
}
