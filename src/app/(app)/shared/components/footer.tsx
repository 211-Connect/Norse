'use client';

import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '../hooks/use-app-config';
import { NEW_TAB_WARNING } from '../lib/constants';
import { parseHtml } from '../lib/parse-html';
import { isSearchPathname } from '../lib/paths';
import { cn } from '../lib/utils';
import { Link } from './link';
import { buttonVariants } from './ui/button';

export function Footer() {
  const appConfig = useAppConfig();
  const { t } = useTranslation('common');

  const v2 = appConfig.featureFlags.enableV2Api;
  const onResults = isSearchPathname(usePathname());
  const brand = appConfig.footer.copyright || appConfig.brand.name;

  return (
    <footer
      className={cn(
        'mt-12 border-t px-3 py-5 print:mt-6',
        v2 && 'mt-2 bg-white py-3',
        v2 && onResults && 'py-1',
        v2 &&
          appConfig.header.safeExit?.enabled &&
          (appConfig.header.position === 'sticky'
            ? !onResults && 'max-md:pb-20'
            : 'max-xl:pb-20'),
        v2 && onResults && 'max-lg:pb-36',
        v2 && 'md:max-xl:text-[11px] md:max-xl:[&_a]:h-7 md:max-xl:[&_a]:px-1',
      )}
    >
      {appConfig.footer?.disclaimer && (
        <div
          className={cn(
            'text-muted-foreground mb-4 max-w-prose text-sm',
            v2 && 'mb-1 text-xs',
          )}
        >
          {parseHtml(appConfig.footer.disclaimer)}
        </div>
      )}
      <div
        className={cn(
          'flex flex-col items-center gap-x-6 gap-y-2 text-xs font-medium sm:flex-row',
          v2 &&
            'flex-row flex-wrap justify-center gap-y-0 md:max-xl:text-[11px]',
        )}
      >
        <p className="text-muted-foreground">
          {t('footer.copyright', {
            text: `${new Date().getFullYear()}${brand ? ` ${brand}` : ''}`,
          })}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 print:hidden">
          <nav aria-label="Footer">
            <ul
              className={cn(
                'flex flex-wrap items-center justify-center gap-3',
                v2 && 'gap-x-1 gap-y-0',
              )}
            >
              {appConfig.pages.privacyPolicyPage.enabled && (
                <li>
                  <Link
                    href="/legal/privacy-policy"
                    className={buttonVariants({ variant: 'link' })}
                  >
                    {appConfig.pages.privacyPolicyPage.title}
                  </Link>
                </li>
              )}

              {appConfig.pages.termsOfUsePage.enabled && (
                <li>
                  <Link
                    className={cn(
                      buttonVariants({ variant: 'link' }),
                      'text-primary! whitespace-pre-wrap',
                    )}
                    href="/legal/terms-of-use"
                  >
                    {appConfig.pages.termsOfUsePage.title}
                  </Link>
                </li>
              )}

              {appConfig.pages.accessibilityPage.enabled && (
                <li>
                  <Link
                    className={cn(
                      buttonVariants({ variant: 'link' }),
                      'text-primary! whitespace-pre-wrap',
                    )}
                    href="/legal/accessibility"
                  >
                    {appConfig.pages.accessibilityPage.title}
                  </Link>
                </li>
              )}

              {/* The way into the SEO landing pages and guide pages
                  (docs/landing-pages.md, docs/guides.md). */}
              {(appConfig.featureFlags.enableLandingPages ||
                appConfig.guides.enabled) &&
                !appConfig.noindex && (
                  <li>
                    <Link
                      className={cn(
                        buttonVariants({ variant: 'link' }),
                        'text-primary! whitespace-pre-wrap',
                      )}
                      href="/sitemap"
                    >
                      {t('footer.sitemap')}
                    </Link>
                  </li>
                )}

              {appConfig.footer.customMenu.map((el) => (
                <li key={el.name}>
                  <Link
                    className={cn(
                      buttonVariants({ variant: 'link' }),
                      'text-primary! flex items-center gap-3 whitespace-pre-wrap',
                    )}
                    target={el.openInNewTab ? '_blank' : undefined}
                    {...(el.openInNewTab && {
                      'aria-label': `${el.name}${NEW_TAB_WARNING}`,
                    })}
                    {...(el.href != null ? { href: el.href } : { href: '' })}
                  >
                    {el.name}
                    {el.openInNewTab && (
                      <span className="sr-only">{NEW_TAB_WARNING}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  );
}
