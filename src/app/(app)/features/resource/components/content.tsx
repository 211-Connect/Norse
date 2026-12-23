'use client';

import { useCallback, useMemo } from 'react';

import { ListingAnalyticsProvider } from '@/app/(app)/shared/context/listing-analytics-context';
import type { CardEntry } from '@/app/(app)/shared/lib/nav-from/nav-from';
import { cn } from '@/app/(app)/shared/lib/utils';
import { loadResourceForPrint } from '@/app/(app)/shared/serverActions/resources/loadResources';
import { fontSans } from '@/app/(app)/shared/styles/fonts';
import { resourcesToPrintableDirectory } from '@/app/(app)/shared/utils/printable-directory-transformers';
import { AppConfig } from '@/types/appConfig';
import { Resource } from '@/types/resource';

import { useResourceViewTracking } from '../hooks/use-resource-view-tracking';
import { LayoutRenderer } from './layout-renderer';
import { Navigation } from './navigation';

type ResourcePageContentProps = {
  resource: Resource;
  layout: AppConfig['resource']['layout'];
  resourceId: string;
  tenantId: string;
  locale: string;
  /**
   * The result click that opened this page (`nav-from`, read on the server): its search, the listing's
   * 1-based position on that results page, and the card's entry. `null` without one.
   */
  searchVisit?: {
    searchId: string;
    rank: number;
    entry: CardEntry;
  } | null;
};

export const ResourcePageContent = ({
  resource,
  layout,
  resourceId,
  tenantId,
  searchVisit = null,
}: ResourcePageContentProps) => {
  const resourceTitle =
    resource.name?.trim() || resource.serviceName?.trim() || '';

  const loadPrintableDirectoryData = useCallback(
    async (printLocale: string) => {
      const freshResource = await loadResourceForPrint(
        resource.id,
        printLocale,
        tenantId,
      );
      const target = freshResource ?? resource;

      return resourcesToPrintableDirectory(
        [target],
        printLocale,
        target.name?.trim() || target.serviceName?.trim() || '',
      );
    },
    [resource, tenantId],
  );

  useResourceViewTracking({
    resourceId,
    resourceTitle,
    tenantId,
    searchVisit,
  });

  const listingAnalytics = useMemo(
    () => ({
      placement: 'resource_page' as const,
      searchId: searchVisit?.searchId,
      rank: searchVisit?.rank,
    }),
    [searchVisit?.searchId, searchVisit?.rank],
  );

  const pageHeadingText = resourceTitle || 'Resource details';

  return (
    <ListingAnalyticsProvider value={listingAnalytics}>
      <div className="container mx-auto flex flex-col gap-2 pt-2 pb-2">
        <h1 className="sr-only">{pageHeadingText}</h1>
        <Navigation
          resource={resource}
          loadPrintableDirectoryData={loadPrintableDirectoryData}
        />

        <div>
          <LayoutRenderer
            layout={layout}
            resource={resource}
            className={cn(fontSans.variable)}
          />
        </div>
      </div>
    </ListingAnalyticsProvider>
  );
};
