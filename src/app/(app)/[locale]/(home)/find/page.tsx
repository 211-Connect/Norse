import { getCookies } from 'cookies-next/server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Metadata } from 'next/types';

import { HomePageBody } from '@/app/(app)/features/home/components/home-page-body';
import { noindexWhen } from '@/app/(app)/features/landing-pages/server/landing-metadata';
import { SearchLanding } from '@/app/(app)/features/search/components/search-landing';
import {
  liftQueryString,
  serializeSearchUrl,
} from '@/app/(app)/features/search/intent';
import { isDirectResultsLink } from '@/app/(app)/features/search/v2/landing';
import { isV2Enabled } from '@/app/(app)/features/search/v2/enabled';
import { appQueryLabel } from '@/app/(app)/features/search/utils/v2-query-text';
import { PageWrapper } from '@/app/(app)/shared/components/page-wrapper';
import initTranslations from '@/app/(app)/shared/i18n/i18n';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';

type Raw = Record<string, string | string[] | undefined>;

const i18nNamespaces = [
  'page-search',
  'page-resource',
  'page-list',
  'common',
  'page-home',
  'page-directories',
  'guides',
];

const toQueryString = (raw: Raw) =>
  new URLSearchParams(
    Object.entries(raw).flatMap(([key, value]) =>
      (Array.isArray(value) ? value : [value ?? '']).map(
        (v) => [key, v] as [string, string],
      ),
    ),
  );

export const generateMetadata = async ({ params }): Promise<Metadata> => {
  const { locale } = await params;
  const appConfig = await getAppConfigWithoutHost(locale);
  return {
    title: `Find help | ${appConfig.meta.title || appConfig.brand.name || ''}`,
    description: appConfig.meta.description,
    ...noindexWhen(true),
  };
};

export default async function FindPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Raw>;
}) {
  const [{ locale }, raw, cookieList] = await Promise.all([
    params,
    searchParams,
    getCookies({ cookies }),
  ]);
  const search = toQueryString(raw);

  if (!isV2Enabled(await getAppConfigWithoutHost(locale))) redirect('/');

  if (isDirectResultsLink(search)) {
    const { intent, envelope } = liftQueryString(search.toString());
    redirect(serializeSearchUrl(intent, envelope));
  }

  if (search.get('query')?.trim() && !search.has('refine')) {
    const withRefine = new URLSearchParams(search);
    withRefine.set('refine', '1');
    redirect(`/find?${withRefine}`);
  }

  const headersList = await headers();
  const nonce = headersList.get('x-nonce') ?? '';
  const appConfig = await getAppConfigWithoutHost(locale);
  const { resources } = await initTranslations(
    locale,
    i18nNamespaces,
    appConfig.i18n.locales,
    appConfig.i18n.defaultLocale,
  );
  const first = (key: string) => search.get(key) ?? undefined;

  return (
    <PageWrapper
      cookies={cookieList}
      translationData={{ i18nNamespaces, locale, resources }}
      search={{
        query: first('query'),
        queryLabel: appQueryLabel(search) ?? undefined,
        location: first('location'),
        coords: first('coords'),
        distance: first('distance'),
      }}
      nonce={nonce}
    >
      <HomePageBody locale={locale} />
      <SearchLanding />
    </PageWrapper>
  );
}
