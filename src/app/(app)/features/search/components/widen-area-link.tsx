'use client';

import { MapPin } from 'lucide-react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

import {
  Alert,
  AlertDescription,
} from '@/app/(app)/shared/components/ui/alert';
import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';

import { useOptionalSearchResults } from '../context/search-results-context';

/**
 * "Didn't find what you need in {area}? Search all of {parent}." under the
 * results of a county, city or ZIP search (docs/area-search.md, "Widening the
 * area"). `inline` is the plain line inside the no-results card. `nofollow`:
 * the link is for visitors, not crawlers.
 */
export function WidenAreaLink({ inline = false }: { inline?: boolean }) {
  const { t } = useTranslation('page-search');
  const widen = useOptionalSearchResults()?.widenArea;
  if (!widen) return null;

  const text = (
    <>
      {t('widen_area_prompt', { area: widen.areaName })}{' '}
      <Link
        href={widen.href}
        rel="nofollow"
        prefetch={false}
        className="text-primary font-semibold underline underline-offset-2"
        onClick={() =>
          trackEvent(
            AnalyticsEvent.SearchWidenArea,
            AnalyticsTools.Umami,
            widen.event,
          )
        }
      >
        {t('widen_area_link', { parent: widen.parentName })}
      </Link>
    </>
  );

  if (inline) {
    return (
      <p data-testid="widen-area" className="text-sm">
        {text}
      </p>
    );
  }
  return (
    <Alert
      data-testid="widen-area"
      className="border-primary/40 flex items-start gap-3 print:hidden"
    >
      {/* Wrapped: Alert absolutely positions a direct svg child. */}
      <span className="text-primary mt-0.5 shrink-0">
        <MapPin className="size-4" aria-hidden="true" />
      </span>
      <AlertDescription className="flex-1">
        <p>{text}</p>
      </AlertDescription>
    </Alert>
  );
}
