'use client';

import { ChevronLeft } from 'lucide-react';
import { Dispatch, SetStateAction, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { CardLayoutRenderer } from '@/app/(app)/features/search/components/card-layout-renderer';
import { SearchCardLayoutConfig } from '@/app/(app)/features/search/types/card-layout-config';
import { DirectoryPrintControl } from '@/app/(app)/shared/components/directory-print/directory-print-control';
import { useDefaultDirectoryPdfDocument } from '@/app/(app)/shared/components/directory-print/use-default-directory-pdf-document';
import { Link } from '@/app/(app)/shared/components/link';
import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/app/(app)/shared/components/ui/card';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useLocalFavorites } from '@/app/(app)/shared/hooks/use-local-favorites';
import { cn, withOptionalTrailingSlash } from '@/app/(app)/shared/lib/utils';
import { loadResources } from '@/app/(app)/shared/serverActions/resources/loadResources';
import { fontSans } from '@/app/(app)/shared/styles/fonts';
import { resourcesToPrintableDirectory } from '@/app/(app)/shared/utils/printable-directory-transformers';
import { MAX_RESOURCE_IDS } from '@/lib/public-endpoint/ids';
import type { ListResource } from '@/app/(app)/shared/utils/listResource';

import {
  RemoveFromListHandler,
  resourceToLocalFavoriteResult,
} from '../utils/favorite-result-transformers';
import { PurgeIconButton } from './purge-icon-button';
import { TooltipIconButton } from './tooltip-icon-button';

type LocalFavoritesSectionProps = {
  cardLayout: SearchCardLayoutConfig;
  resources: ListResource[];
  loading: boolean;
  /** The resources could not be loaded. */
  failed: boolean;
  setResources: Dispatch<SetStateAction<ListResource[]>>;
};

export function LocalFavoritesSection({
  cardLayout,
  resources,
  loading,
  failed,
  setResources,
}: LocalFavoritesSectionProps) {
  const { t } = useTranslation('page-list');
  const appConfig = useAppConfig();
  const { localFavoriteIds, removeLocalFavorite, clearLocalFavorites } =
    useLocalFavorites();

  const handleRemoveFromList = useCallback<RemoveFromListHandler>(
    (_listId: string, favoriteId: string) => {
      removeLocalFavorite(favoriteId);
      setResources((prev) => prev.filter((r) => r.id !== favoriteId));
    },
    [removeLocalFavorite, setResources],
  );

  const results = resources.map((r) =>
    resourceToLocalFavoriteResult(r, handleRemoveFromList),
  );

  const loadPrintableData = useCallback(
    async (locale: string) => {
      const freshResources = await loadResources(
        // As many as the list on screen shows (`useLocalFavoriteResources`).
        localFavoriteIds.slice(0, MAX_RESOURCE_IDS),
        locale,
        appConfig.tenantId,
      );

      // The print dialog then says it could not load, instead of printing an empty list.
      if (!freshResources) return null;

      return resourcesToPrintableDirectory(
        freshResources,
        locale,
        t('local_list.title'),
      );
    },
    [localFavoriteIds, appConfig.tenantId, t],
  );
  const renderPdfDocument = useDefaultDirectoryPdfDocument();

  return (
    <div className="flex w-full flex-col p-6 lg:max-w-137.5 lg:pl-5">
      <Card className="rounded-none border-none bg-transparent p-0 shadow-none">
        <CardHeader>
          <CardTitle>{t('local_list.title')}</CardTitle>
          <CardDescription>{t('local_list.description')}</CardDescription>
        </CardHeader>
      </Card>

      <div className="mt-2 flex items-center justify-between print:hidden">
        <Link
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'items-center gap-1',
          )}
          href={withOptionalTrailingSlash('/')}
          data-testid="back-to-home"
        >
          <ChevronLeft className="size-4" />
          {t('back_to_home')}
        </Link>

        {results.length > 0 && (
          <div className="flex items-center gap-2">
            <TooltipIconButton label={t('tooltips.print')}>
              <DirectoryPrintControl
                loadData={loadPrintableData}
                variant="icon"
                testId="print-local-directory-btn"
                renderDocument={renderPdfDocument}
              />
            </TooltipIconButton>
            <TooltipIconButton label={t('tooltips.purge')}>
              <PurgeIconButton
                onConfirm={() => {
                  clearLocalFavorites();
                  setResources([]);
                }}
                testId="purge-local-list-btn"
              />
            </TooltipIconButton>
          </div>
        )}
      </div>

      {loading && localFavoriteIds.length > 0 && (
        <div className="text-muted-foreground mt-4 text-sm">
          {t('local_list.loading')}
        </div>
      )}

      {!loading && failed && (
        <p role="alert" className="text-destructive mt-4 text-sm">
          {t('print_dialog.load_error')}
        </p>
      )}

      {!loading && !failed && results.length === 0 && (
        <Card className="mt-4">
          <CardContent className="flex flex-col items-center gap-2 py-8 text-center">
            <p className="font-semibold">{t('local_list.empty_title')}</p>
            <p className="text-muted-foreground text-sm">
              {t('local_list.empty_description')}
            </p>
          </CardContent>
        </Card>
      )}

      <div
        className={cn('mt-2 flex flex-col gap-2 font-sans', fontSans.variable)}
      >
        {results.map((result) => (
          <CardLayoutRenderer
            key={result._id}
            result={result}
            layout={cardLayout}
          />
        ))}
      </div>
    </div>
  );
}
