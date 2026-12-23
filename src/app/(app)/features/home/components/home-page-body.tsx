import { getCookies } from 'cookies-next/server';
import { cookies } from 'next/headers';
import { Suspense } from 'react';

import { GuidesHomeSection } from '@/app/(app)/features/guides/components/guides-home-section';
import { GuidesProvider } from '@/app/(app)/features/guides/components/guides-provider';
import {
  getGuidesData,
  getGuidesExtras,
} from '@/app/(app)/features/guides/server/guides-data';
import { DataProviders } from '@/app/(app)/shared/components/data-providers';
import { DirectoryDownloadDialog } from '@/app/(app)/shared/components/directory-print/directory-download-dialog';
import { TourProvider } from '@/app/(app)/shared/context/tour-provider';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';

import Alert from './alert';
import { CategoriesSection } from './categories-section';
import { HeroSection } from './hero-section';
import { HighlightsSection } from './highlights-section';
import { NewHomeContent } from './new-home-content';

/** The home page's content, shared by `/` and `/find`. Pages using it load the `guides` namespace. */
export async function HomePageBody({ locale }: { locale: string }) {
  const appConfig = await getAppConfigWithoutHost(locale);

  const guidesPlacement = appConfig.guides.enabled
    ? appConfig.guides.homePlacement
    : 'hidden';
  const guides =
    guidesPlacement === 'hidden'
      ? null
      : await getGuidesData(appConfig.tenantId, locale);
  const guidesExtras = guides
    ? await getGuidesExtras(
        appConfig.tenantId,
        guides,
        await getCookies({ cookies }),
      )
    : null;
  const guidesSection = guides ? (
    <GuidesHomeSection className="p-4 sm:p-8" />
  ) : null;

  const content = appConfig?.newLayout?.enabled ? (
    <>
      <NewHomeContent />
      {/* The new layout has no topics on the home page. */}
      {guidesSection}
    </>
  ) : (
    <>
      <HeroSection />
      <Alert />
      <HighlightsSection />
      {guidesPlacement === 'above_topics' && guidesSection}
      <CategoriesSection className="p-4 sm:p-8" />
      {guidesPlacement === 'below_topics' && guidesSection}
      <DataProviders />
    </>
  );

  return (
    <>
      <h1 className="sr-only">Search by Keyword or Topic</h1>
      <Suspense fallback={null}>
        <DirectoryDownloadDialog locale={locale} />
      </Suspense>
      <TourProvider announcement={appConfig.featureFlags.enableV2Api}>
        {guides ? (
          <GuidesProvider data={guides} {...guidesExtras}>
            {content}
          </GuidesProvider>
        ) : (
          content
        )}
      </TourProvider>
    </>
  );
}
