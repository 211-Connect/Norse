import { getCookies } from 'cookies-next/server';
import { cookies, headers } from 'next/headers';
import { notFound, permanentRedirect } from 'next/navigation';
import { Metadata } from 'next/types';

import { GuideAreaPage } from '@/app/(app)/features/guides/components/guide-area-page';
import { GuidesProvider } from '@/app/(app)/features/guides/components/guides-provider';
import { guidePageHref } from '@/app/(app)/features/guides/lib/guide-pages';
import {
  getGuidePageContent,
  guideSectionSearchHrefs,
  resolveGuidePage,
} from '@/app/(app)/features/guides/server/guide-page-data';
import {
  getGuidesData,
  getReadyMadeAreas,
} from '@/app/(app)/features/guides/server/guides-data';
import { landingMetadata } from '@/app/(app)/features/landing-pages/server/landing-metadata';
import { landingOrigin } from '@/app/(app)/features/landing-pages/server/landing-page-data';
import { PageWrapper } from '@/app/(app)/shared/components/page-wrapper';
import initTranslations from '@/app/(app)/shared/i18n/i18n';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';
import { protectPage } from '@/lib/arcjet-page';

const i18nNamespaces = ['guides', 'page-list', 'common'];

type Props = {
  params: Promise<{ locale: string; guide: string; area: string }>;
};

/** The page, or its redirect / 404 (docs/guides.md, "Guide pages"). */
async function getPage(locale: string, guidePart: string, areaPart: string) {
  const appConfig = await getAppConfigWithoutHost(locale);
  const page = await resolveGuidePage(appConfig, locale, guidePart, areaPart);
  if (page.kind === 'redirect') {
    permanentRedirect(
      guidePageHref(page.path, locale, appConfig.i18n.defaultLocale),
    );
  }
  if (page.kind !== 'page') notFound();
  return { appConfig, page };
}

export const generateMetadata = async ({
  params,
}: Props): Promise<Metadata> => {
  const { locale, guide, area } = await params;
  await protectPage(`/${locale}/guides/${guide}/${area}`);
  const { appConfig, page } = await getPage(locale, guide, area);
  const [{ t }, origin] = await Promise.all([
    initTranslations(
      locale,
      i18nNamespaces,
      appConfig.i18n.locales,
      appConfig.i18n.defaultLocale,
    ),
    landingOrigin(appConfig),
  ]);
  return landingMetadata({
    appConfig,
    origin,
    locale,
    alternates: page.alternates,
    searchParams: {},
    title: t('page.title', {
      ns: 'guides',
      guide: page.guide.name,
      area: page.area.name,
    }),
    description: t('page.meta_description', {
      ns: 'guides',
      guide: page.guide.name,
      area: page.area.name,
      description: page.guide.description,
    }).trim(),
  });
};

/** `/guides/{id}-{name}/{area}`: a ready-made guide as a web page. */
export default async function GuideAreaRoute({ params }: Props) {
  const [{ locale, guide, area }, cookieList, headersList] = await Promise.all([
    params,
    getCookies({ cookies }),
    headers(),
  ]);

  // Before any data fetch or streaming, so a denial is a real 403.
  await protectPage(`/${locale}/guides/${guide}/${area}`);

  const { appConfig, page } = await getPage(locale, guide, area);
  const { tenantId } = appConfig;
  const [{ t, resources }, content, data] = await Promise.all([
    initTranslations(
      locale,
      i18nNamespaces,
      appConfig.i18n.locales,
      appConfig.i18n.defaultLocale,
    ),
    getGuidePageContent(tenantId, locale, page.guide.id, page.area),
    getGuidesData(tenantId, locale),
  ]);
  if (!content) notFound();
  const searchHrefs = await guideSectionSearchHrefs(
    appConfig,
    locale,
    page.area,
    content,
  );
  const readyMade = await getReadyMadeAreas(tenantId, data);

  return (
    <PageWrapper
      cookies={cookieList}
      translationData={{ i18nNamespaces, locale, resources }}
      nonce={headersList.get('x-nonce') ?? ''}
    >
      <GuidesProvider
        data={data}
        readyMade={readyMade}
        visitorAreaId={page.area.id}
      >
        <GuideAreaPage
          t={t}
          guide={page.guide}
          area={page.area}
          content={content}
          searchHrefs={searchHrefs}
          updated={new Date(content.generatedAt).toLocaleDateString(locale, {
            dateStyle: 'long',
          })}
          otherGuides={page.otherGuides}
          otherAreas={page.otherAreas}
        />
      </GuidesProvider>
    </PageWrapper>
  );
}
