'use client';

import { useCallback } from 'react';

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
};

export const ResourcePageContent = ({
  resource,
  layout,
  resourceId,
  tenantId,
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

  useResourceViewTracking({ resourceId, resourceTitle, tenantId });

  const pageHeadingText = resourceTitle || 'Resource details';

  return (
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
  );
};
