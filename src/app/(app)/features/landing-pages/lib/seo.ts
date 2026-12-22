/**
 * Canonical and hreflang URLs of a landing page, and where its redirects go
 * (docs/landing-pages.md, "The page"). Pure.
 */
import { withOptionalTrailingSlash } from '@/app/(app)/shared/lib/utils';

import { localizedLandingHref } from './slugs';

/**
 * A redirect target as a site path in the page's locale: a landing path
 * (`topic/place`) or a stored site path (`/search?…`), with the locale prefix
 * the tenant uses for that locale.
 *
 * @param refinements The request's refinements (`refinementQuery`): kept, and
 *   they replace the target's own values of the same keys.
 */
export function redirectHref(
  target: string,
  locale: string,
  defaultLocale: string,
  refinements = '',
): string {
  const href = !target.startsWith('/')
    ? localizedLandingHref(target, locale, defaultLocale)
    : withOptionalTrailingSlash(
        locale === defaultLocale ? target : `/${locale}${target}`,
      );
  if (!refinements) return href;
  const at = href.indexOf('?');
  const params = new URLSearchParams(at < 0 ? '' : href.slice(at + 1));
  const added = new URLSearchParams(refinements);
  for (const key of new Set(added.keys())) params.delete(key);
  for (const [key, value] of added) params.append(key, value);
  return `${at < 0 ? href : href.slice(0, at)}?${params}`;
}

/**
 * The locales search engines are pointed to (Landing Pages tab, "Languages
 * for search engines"): the selection, else the default locale.
 */
export function indexedLandingLocales(
  selected: readonly string[] | null | undefined,
  defaultLocale: string,
): string[] {
  const locales = [...new Set(selected ?? [])];
  return locales.length > 0 ? locales : [defaultLocale];
}

/** `alternates` without the locales search engines are not pointed to. */
export function indexedAlternates(
  alternates: Record<string, string>,
  indexedLocales: readonly string[],
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(alternates).filter(([locale]) =>
      indexedLocales.includes(locale),
    ),
  );
}

/**
 * The page's canonical URL and its language versions (`x-default` is the
 * default locale's, when it is listed), on the canonical host. Page 2 onwards keeps `?page=n`,
 * so each page of results is its own canonical page.
 */
export function landingAlternates({
  origin,
  locale,
  defaultLocale,
  alternates,
  page,
  indexedLocales,
}: {
  /** `https://search.example.org`. */
  origin: string;
  locale: string;
  defaultLocale: string;
  /** Locale → current path without prefix. */
  alternates: Record<string, string>;
  page: number;
  /**
   * Only these locales are listed as language versions, and none at all on
   * a page in another locale (it is `noindex`). Every locale when unset.
   */
  indexedLocales?: readonly string[];
}): { canonical: string; languages: Record<string, string> } {
  const suffix = page > 1 ? `?page=${page}` : '';
  const url = (pathLocale: string, path: string) =>
    `${origin}${localizedLandingHref(path, pathLocale, defaultLocale)}${suffix}`;
  const listed = !indexedLocales
    ? alternates
    : indexedLocales.includes(locale)
      ? indexedAlternates(alternates, indexedLocales)
      : {};
  const languages: Record<string, string> = {};
  for (const [pathLocale, path] of Object.entries(listed)) {
    languages[pathLocale] = url(pathLocale, path);
  }
  const fallback = listed[defaultLocale];
  if (fallback) languages['x-default'] = url(defaultLocale, fallback);
  return {
    canonical: url(locale, alternates[locale] ?? Object.values(alternates)[0]),
    languages,
  };
}

/**
 * schema.org `BreadcrumbList` for the page's breadcrumbs, as the text of a
 * `<script type="application/ld+json">`. The last crumb (the page itself) has
 * no link and gets the page's own URL. `<` is escaped so no text can close
 * the script element.
 */
export function breadcrumbJsonLd(
  crumbs: readonly { label: string; href?: string }[],
  origin: string,
  pagePath: string,
): string {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => {
      const last = index === crumbs.length - 1;
      // A parent coverage hides has no link: a name without an item.
      const path = crumb.href ?? (last ? pagePath : null);
      return {
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.label,
        ...(path ? { item: `${origin}${path}` } : {}),
      };
    }),
  }).replace(/</g, '\\u003c');
}
