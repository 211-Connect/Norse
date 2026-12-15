'use client';

import { useTranslation } from 'react-i18next';

import { Badge } from '@/app/(app)/shared/components/ui/badge';

/**
 * Marks a default location that is an area (it has a `regionId`): sources
 * following it search the area's shape, not a radius around a point.
 */
export function RegionSearchBadge() {
  const { t } = useTranslation('page-directories');

  return (
    <Badge
      variant="outline"
      className="font-normal"
      data-testid="region-search-badge"
    >
      {t('default_query_config.region_search_badge', {
        ns: 'page-directories',
      })}
    </Badge>
  );
}
