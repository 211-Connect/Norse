import { getCookies } from 'cookies-next/server';
import { cookies, headers } from 'next/headers';
import { Metadata } from 'next/types';

import { LandingHeader } from '@/app/(app)/features/landing-pages/components/landing-header';
import { LandingPlaces } from '@/app/(app)/features/landing-pages/components/landing-places';
import { LandingResultsPage } from '@/app/(app)/features/landing-pages/components/landing-results-page';
import { landingMetadata } from '@/app/(app)/features/landing-pages/server/landing-metadata';
import {
  getLandingHub,
  getLandingResults,
  landingOrigin,
} from '@/app/(app)/features/landing-pages/server/landing-page-data';
import { type RawSearchParams } from '@/app/(app)/features/search/intent';
import initTranslations from '@/app/(app)/shared/i18n/i18n';
import { protectPage } from '@/lib/arcjet-page';

const i18nNamespaces = ['page-search', 'page-resource', 'page-list', 'common'];

type Props = {
  params: Promise<{ locale: string; topic: string }>;
  searchParams: Promise<RawSearchParams>;
};

/**
 * `/{topic-slug}`: the topic's services across the tenant, with links to its
 * state (or county) pages (docs/landing-pages.md, "Topic hub").
 */
export const generateMetadata = async ({
  params,
  searchParams,
}: Props): Promise<Metadata> => {
  const [{ locale, topic }, rawParams] = await Promise.all([
    params,
    searchParams,
  ]);
  await protectPage(`/${locale}/${topic}`);
  const hub = await getLandingHub(locale, topic);
  return landingMetadata({
    appConfig: hub.appConfig,
    origin: await landingOrigin(hub.appConfig),
    locale,
    alternates: hub.alternates,
    searchParams: rawParams,
    title: `${hub.topic.name} | ${hub.appConfig.brand.name}`,
  });
};

export default async function LandingHubPage({ params, searchParams }: Props) {
  const [{ locale, topic }, rawParams, cookieList] = await Promise.all([
    params,
    searchParams,
    getCookies({ cookies }),
  ]);

  // Before any data fetch or streaming, so a denial is a real 403.
  await protectPage(`/${locale}/${topic}`);

  const hub = await getLandingHub(locale, topic);
  const { appConfig } = hub;
  const [results, { resources }, origin, headersList] = await Promise.all([
    getLandingResults(
      appConfig,
      { id: `hub:${topic}`, topic: hub.topic, region: null },
      locale,
      rawParams,
    ),
    initTranslations(
      locale,
      i18nNamespaces,
      appConfig.i18n.locales,
      appConfig.i18n.defaultLocale,
    ),
    landingOrigin(appConfig),
    headers(),
  ]);

  return (
    <LandingResultsPage
      cookies={cookieList}
      translationData={{ i18nNamespaces, locale, resources }}
      nonce={headersList.get('x-nonce') ?? ''}
      origin={origin}
      path={hub.path}
      crumbs={hub.crumbs}
      results={results}
      header={
        <LandingHeader
          crumbs={hub.crumbs}
          crumbsLabel={hub.labels.breadcrumbs}
          h1={hub.topic.name}
          intro=""
        />
      }
      footer={
        <LandingPlaces heading={hub.labels.byRegion} groups={hub.areas} />
      }
    />
  );
}
