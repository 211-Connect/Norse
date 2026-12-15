'use client';

import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { cn } from '@/app/(app)/shared/lib/utils';
import {
  searchDistanceAtom,
  searchRegionAtom,
} from '@/app/(app)/shared/store/search';
import { areaDistance, DEFAULT_RADIUS_MATCH } from '@/types/areaSearch';

/**
 * One line under the radius select, saying what the picked radius covers.
 * An area search: what the radius adds, per the tenant's "Radius: what it
 * reaches" setting (`radiusMatch`), see docs/area-search.md. A point search:
 * results serve the searched point, and a radius only narrows them to those
 * located near it, so "Any" lists more than "2 miles" (Norse-API's default
 * `geo_type`).
 */
export function RadiusExplainer({ className }: { className?: string }) {
  const { t } = useTranslation('page-search');
  const appConfig = useAppConfig();
  const region = useAtomValue(searchRegionAtom);
  const distance = useAtomValue(searchDistanceAtom);

  const miles = areaDistance(distance);
  if (appConfig?.featureFlags?.enableV2Api) return null;

  const radiusMatch = appConfig?.search?.radiusMatch ?? DEFAULT_RADIUS_MATCH;
  const text = region
    ? miles
      ? t(`radius_hint_${radiusMatch}`, { miles })
      : t('radius_hint_area_only')
    : miles
      ? t('radius_hint_point', { miles })
      : t('radius_hint_point_any');

  return (
    <p
      aria-live="polite"
      className={cn('text-muted-foreground text-xs', className)}
      data-testid="radius-explainer"
    >
      {text}
    </p>
  );
}
