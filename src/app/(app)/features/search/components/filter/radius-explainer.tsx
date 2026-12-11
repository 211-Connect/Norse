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
 * (`radiusMatch`) — see docs/area-search.md. Nothing for an address search
 * or an area-only search.
 */
export function RadiusExplainer({ className }: { className?: string }) {
  const { t } = useTranslation('page-search');
  const appConfig = useAppConfig();
  const region = useAtomValue(searchRegionAtom);
  const distance = useAtomValue(searchDistanceAtom);

  const miles = areaDistance(distance);
  if (appConfig?.featureFlags?.enableV2Api) return null;
  if (!region || !miles) return null;

  const radiusMatch = appConfig?.search?.radiusMatch ?? DEFAULT_RADIUS_MATCH;
  const text = t(`radius_hint_${radiusMatch}`, { miles });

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
