import { getCookies } from 'cookies-next/server';
import { cookies, headers } from 'next/headers';
import { Metadata } from 'next/types';

import { LandingHeader } from '@/app/(app)/features/landing-pages/components/landing-header';
import { LandingPlaces } from '@/app/(app)/features/landing-pages/components/landing-places';
import { LandingResultsPage } from '@/app/(app)/features/landing-pages/components/landing-results-page';
import { localizedLandingHref } from '@/app/(app)/features/landing-pages/lib/slugs';
import { landingMetadata } from '@/app/(app)/features/landing-pages/server/landing-metadata';
import {
  getLandingContent,
  getLandingPage,
  getLandingResults,
  getLandingWidenArea,
  getLowResultsNotice,
  landingOrigin,
} from '@/app/(app)/features/landing-pages/server/landing-page-data';
import { type RawSearchParams } from '@/app/(app)/features/search/intent';
import initTranslations from '@/app/(app)/shared/i18n/i18n';
import { protectPage } from '@/lib/arcjet-page';

const i18nNamespaces = ['page-search', 'page-resource', 'page-list', 'common'];

type Props = {
  params: Promise<{ locale: string; topic: string; place: string }>;
  searchParams: Promise<RawSearchParams>;
};

export const generateMetadata = async ({
  params,
  searchParams,
}: Props): Promise<Metadata> => {
  const [{ locale, topic, place }, rawParams] = await Promise.all([
    params,
    searchParams,
  ]);
  await protectPage(`/${locale}/${topic}/${place}`);
  const { appConfig, page } = await getLandingPage(
    locale,
    topic,
    place,
    rawParams,
  );
  const [{ copy }, origin] = await Promise.all([
    getLandingContent(appConfig, page, locale),
    landingOrigin(appConfig),
  ]);
  return landingMetadata({
    appConfig,
    origin,
    locale,
    alternates: page.alternates,
    searchParams: rawParams,
    title: copy.title,
    description: copy.description,
    noindex: page.visibility === 'noindex',
  });
};

export default async function LandingPage({ params, searchParams }: Props) {
  const [{ locale, topic, place }, rawParams, cookieList] = await Promise.all([
    params,
    searchParams,
    getCookies({ cookies }),
  ]);

  // Before any data fetch or streaming, so a denial is a real 403.
  await protectPage(`/${locale}/${topic}/${place}`);

  const { appConfig, page } = await getLandingPage(
    locale,
    topic,
    place,
    rawParams,
  );
  const [content, results, { resources }, origin, headersList, notice] =
    await Promise.all([
      getLandingContent(appConfig, page, locale),
      getLandingResults(appConfig, page, locale, rawParams),
      initTranslations(
        locale,
        i18nNamespaces,
        appConfig.i18n.locales,
        appConfig.i18n.defaultLocale,
      ),
      landingOrigin(appConfig),
      headers(),
      getLowResultsNotice(appConfig, page, locale, rawParams),
    ]);
  const widenArea = await getLandingWidenArea(
    appConfig,
    page,
    locale,
    rawParams,
    results.base,
  );

  return (
    <LandingResultsPage
      cookies={cookieList}
      translationData={{ i18nNamespaces, locale, resources }}
      nonce={headersList.get('x-nonce') ?? ''}
      origin={origin}
      path={localizedLandingHref(
        page.path,
        locale,
        appConfig.i18n.defaultLocale,
      )}
      crumbs={content.crumbs}
      results={results}
      widenArea={widenArea}
      landingPageId={page.id}
      header={
        <LandingHeader
          notice={notice}
          crumbs={content.crumbs}
          crumbsLabel={content.labels.breadcrumbs}
          h1={content.copy.h1}
          intro={content.copy.intro}
        />
      }
      footer={
        <LandingPlaces
          heading={content.labels.otherAreas}
          groups={content.areas}
        />
      }
    />
  );
}
