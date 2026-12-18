import { getCookies } from 'cookies-next/server';
import { cookies, headers } from 'next/headers';
import { Metadata } from 'next/types';

import {
  HtmlSitemap,
  SitemapTopicList,
} from '@/app/(app)/features/landing-pages/components/html-sitemap';
import {
  sitemapLocales,
  splitsByTopic,
} from '@/app/(app)/features/landing-pages/lib/htmlSitemap';
import { GuidesSitemap } from '@/app/(app)/features/guides/components/guides-sitemap';
import {
  indexedLandingLocales,
  landingAlternates,
} from '@/app/(app)/features/landing-pages/lib/seo';
import { localizedLandingHref } from '@/app/(app)/features/landing-pages/lib/slugs';
import { getHtmlSitemap } from '@/app/(app)/features/landing-pages/server/html-sitemap';
import { PageWrapper } from '@/app/(app)/shared/components/page-wrapper';
import initTranslations from '@/app/(app)/shared/i18n/i18n';
import { protectPage } from '@/lib/arcjet-page';
import { noindexWhen } from '@/app/(app)/features/landing-pages/server/landing-metadata';

const i18nNamespaces = ['common'];

type Props = { params: Promise<{ locale: string }> };

/**
 * The HTML sitemap: landing pages (docs/landing-pages.md, "Sitemaps") and
 * ready-made guide pages (docs/guides.md, "Guide pages").
 */
export const generateMetadata = async ({
  params,
}: Props): Promise<Metadata> => {
  const { locale } = await params;
  await protectPage(`/${locale}/sitemap`);
  const { appConfig, sitemap, origin, linkLocale } =
    await getHtmlSitemap(locale);
  const locales = sitemap
    ? sitemapLocales(sitemap)
    : indexedLandingLocales(
        appConfig.landingPages.indexedLocales,
        appConfig.i18n.defaultLocale,
      );
  const { t } = await initTranslations(
    locale,
    i18nNamespaces,
    appConfig.i18n.locales,
    appConfig.i18n.defaultLocale,
  );
  const title = `${t('footer.sitemap')} | ${appConfig.brand.name}`;
  return {
    title,
    // Another locale's pages: not this locale's sitemap. Never loosens the
    // layout's `noindex, nofollow` on a deployment that blocks crawlers.
    ...noindexWhen(linkLocale !== locale),
    alternates: landingAlternates({
      origin,
      locale,
      defaultLocale: appConfig.i18n.defaultLocale,
      alternates: Object.fromEntries(locales.map((l) => [l, 'sitemap'])),
      page: 1,
      indexedLocales: appConfig.landingPages.indexedLocales,
    }),
  };
};

export default async function SitemapPage({ params }: Props) {
  const [{ locale }, cookieList, headersList] = await Promise.all([
    params,
    getCookies({ cookies }),
    headers(),
  ]);
  await protectPage(`/${locale}/sitemap`);
  const { appConfig, topics, guides, linkLocale } =
    await getHtmlSitemap(locale);
  const { t, resources } = await initTranslations(
    locale,
    i18nNamespaces,
    appConfig.i18n.locales,
    appConfig.i18n.defaultLocale,
  );
  const href = (path: string) =>
    localizedLandingHref(path, linkLocale, appConfig.i18n.defaultLocale);

  return (
    <PageWrapper
      cookies={cookieList}
      translationData={{ i18nNamespaces, locale, resources }}
      nonce={headersList.get('x-nonce') ?? ''}
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
        <h1 className="text-2xl font-semibold">{t('footer.sitemap')}</h1>
        {topics.length > 0 &&
          (splitsByTopic(topics) ? (
            <SitemapTopicList topics={topics} href={href} />
          ) : (
            <HtmlSitemap topics={topics} href={href} />
          ))}
        {appConfig.guides.enabled && (
          <GuidesSitemap
            heading={t('header.guides')}
            guides={guides}
            href={href}
          />
        )}
      </div>
    </PageWrapper>
  );
}
