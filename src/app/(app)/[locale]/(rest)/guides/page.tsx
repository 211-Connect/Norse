import { getCookies } from 'cookies-next/server';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Metadata } from 'next/types';

import { GuidesPage } from '@/app/(app)/features/guides/components/guides-page';
import { GuidesProvider } from '@/app/(app)/features/guides/components/guides-provider';
import {
  getGuidesData,
  getGuidesExtras,
} from '@/app/(app)/features/guides/server/guides-data';
import { PageWrapper } from '@/app/(app)/shared/components/page-wrapper';
import initTranslations from '@/app/(app)/shared/i18n/i18n';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';

const i18nNamespaces = ['guides', 'page-list', 'common'];

type GuidesRouteProps = {
  params: Promise<{ locale: string }>;
};

export const generateMetadata = async ({
  params,
}: GuidesRouteProps): Promise<Metadata> => {
  const { locale } = await params;
  const appConfig = await getAppConfigWithoutHost(locale);
  const { t } = await initTranslations(
    locale,
    i18nNamespaces,
    appConfig.i18n.locales,
    appConfig.i18n.defaultLocale,
  );

  return {
    title: appConfig.guides.texts.heading || t('meta_title', { ns: 'guides' }),
    description: t('meta_description', { ns: 'guides' }),
  };
};

/** `/guides`: every published guide of the tenant (docs/guides.md). */
export default async function GuidesRoute({ params }: GuidesRouteProps) {
  const { locale } = await params;
  const appConfig = await getAppConfigWithoutHost(locale);
  if (!appConfig.guides.enabled) notFound();

  const [{ resources }, data, cookieList, headersList] = await Promise.all([
    initTranslations(
      locale,
      i18nNamespaces,
      appConfig.i18n.locales,
      appConfig.i18n.defaultLocale,
    ),
    getGuidesData(appConfig.tenantId, locale),
    getCookies({ cookies }),
    headers(),
  ]);

  const extras = await getGuidesExtras(appConfig.tenantId, data, cookieList);

  return (
    <PageWrapper
      cookies={cookieList}
      translationData={{ i18nNamespaces, locale, resources }}
      nonce={headersList.get('x-nonce') ?? ''}
    >
      <GuidesProvider data={data} {...extras}>
        <GuidesPage data={data} />
      </GuidesProvider>
    </PageWrapper>
  );
}
