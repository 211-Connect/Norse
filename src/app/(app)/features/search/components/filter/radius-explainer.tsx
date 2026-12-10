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
 * One line under the radius select on an area search, saying what the picked
 * radius adds, per the tenant's "Radius: what it reaches" setting
 * (`radiusMatch`) — see docs/area-search.md. Nothing for an address search.
 */
export function RadiusExplainer({ className }: { className?: string }) {
  const { t } = useTranslation('page-search');
  const appConfig = useAppConfig();
  const region = useAtomValue(searchRegionAtom);
  const distance = useAtomValue(searchDistanceAtom);

  if (!region) return null;

  const miles = areaDistance(distance);
  const radiusMatch = appConfig?.search?.radiusMatch ?? DEFAULT_RADIUS_MATCH;
  const text = miles
    ? t(`radius_hint_${radiusMatch}`, { miles })
    : t('radius_hint_area_only');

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
