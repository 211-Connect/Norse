'use client';

import { useAtom, useSetAtom } from 'jotai';
import {
  AlignJustifyIcon,
  BookOpen,
  FileDown,
  Heart,
  HomeIcon,
  LogIn,
  LogOut,
  Search,
} from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useTopLoader } from 'nextjs-toploader';
import { useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '../hooks/use-app-config';
import {
  HEADER_DESKTOP_ID,
  HEADER_ID,
  PHONE_LOGO_BAR_STAYS,
  HEADER_MOBILE_ID,
  MAIN_CONTENT_ID,
  NEW_TAB_WARNING,
} from '../lib/constants';
import { cn, withOptionalTrailingSlash } from '../lib/utils';
import {
  HIDDEN_UNDER_A_PANEL,
  HIDDEN_WHILE_HEADER_LEAVES,
  QUICK_EXIT_CLASSNAME,
  SafeExitLink,
} from './safe-exit-link';
import {
  dialogsAtom,
  menuToolsHostAtom,
  mobileMenuOpenAtom,
} from '../store/dialogs';
import { usePrintableDirectoryAccess } from '../hooks/use-printable-directory-capability';
import { shouldShowPrintableDirectoriesLink } from '../utils/canAccessPrintableDirectories';
import { FontSizeToggle } from './accessibility/font-size-toggle';
import { LanguageSwitcher } from './language-switcher';
import { Link } from './link';
import { ReportButton } from './report-button';
import { Button, buttonVariants } from './ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from './ui/sheet';

const SAFE_EXIT_KEY = 'item-safe-exit-8';

export function Header() {
  const appConfig = useAppConfig();
  const v2 = appConfig.featureFlags.enableV2Api;
  const { t, i18n } = useTranslation('common');
  const router = useRouter();
  const pathname = usePathname();
  const { start } = useTopLoader();

  const session = useSession();
  const setDialogStore = useSetAtom(dialogsAtom);
  const setMenuToolsHost = useSetAtom(menuToolsHostAtom);
  const [opened, setOpened] = useAtom(mobileMenuOpenAtom);
  useEffect(() => setOpened(false), [pathname, setOpened]);

  const requireAuthenticationForFavorites =
    appConfig.featureFlags.requireAuthenticationForFavorites;

  const newLayoutEnabled = useMemo(
    () => appConfig?.newLayout?.enabled,
    [appConfig],
  );

  const logoUrl = useMemo(
    () =>
      newLayoutEnabled
        ? appConfig?.newLayout?.logoUrl
        : appConfig?.brand?.logoUrl,
    [
      appConfig?.brand?.logoUrl,
      appConfig?.newLayout?.logoUrl,
      newLayoutEnabled,
    ],
  );

  const currentPath = useMemo(() => {
    const normalizedPathname = pathname?.replace(/\/+$/, '') || '/';
    const localePrefix =
      i18n.language && i18n.language !== appConfig.i18n.defaultLocale
        ? `/${i18n.language}`
        : '';

    if (
      localePrefix &&
      (normalizedPathname === localePrefix ||
        normalizedPathname.startsWith(`${localePrefix}/`))
    ) {
      const localizedPath = normalizedPathname.slice(localePrefix.length);

      return localizedPath === '' ? '/' : localizedPath;
    }

    return normalizedPathname === '' ? '/' : normalizedPathname;
  }, [appConfig.i18n.defaultLocale, i18n.language, pathname]);

  const getAriaCurrent = useCallback(
    (href: string | null | undefined) => {
      if (!href || !href.startsWith('/')) {
        return undefined;
      }

      const normalizedHref = href.replace(/\/+$/, '') || '/';

      return currentPath === normalizedHref ? 'page' : undefined;
    },
    [currentPath],
  );

  const logoAlt = useMemo(() => {
    const brandName = appConfig.brand.name?.trim();

    return brandName ? `${brandName} home page` : (t('header.home') ?? 'Home');
  }, [appConfig.brand.name, t]);

  const favoritesButtonLabel =
    appConfig.header.favoritesButtonLabel?.trim() || t('header.my_stuff');
  const feedbackButtonLabel =
    appConfig.header.feedbackButtonLabel?.trim() || t('header.report');
  const { canAccess: hasPrintableDirectoriesAccess } =
    usePrintableDirectoryAccess();
  const showGuidesLink =
    appConfig.guides.enabled && appConfig.guides.showInHeaderMenu;
  const showPrintableDirectoriesLink = shouldShowPrintableDirectoriesLink(
    hasPrintableDirectoriesAccess,
    appConfig,
  );

  const myStuffButton = (
    <Button
      className={cn(
        'flex items-center gap-[5px] hover:cursor-pointer',
        newLayoutEnabled && '!bg-white',
      )}
      variant="outline"
      data-testid="favorites-btn"
      onClick={(event) => {
        if (session.status === 'unauthenticated') {
          if (!requireAuthenticationForFavorites) {
            start();
            router.push(withOptionalTrailingSlash('/favorites/local'));
          } else {
            const trigger = event.currentTarget as HTMLElement;
            setTimeout(() => {
              setDialogStore((prev) => ({
                ...prev,
                promptAuth: {
                  ...prev.promptAuth,
                  open: true,
                  returnFocusTo: trigger,
                },
              }));
            });
          }
        } else {
          start();
          router.push(withOptionalTrailingSlash('/favorites'));
        }
      }}
    >
      <Heart className="size-4" aria-hidden="true" />
      {favoritesButtonLabel}
    </Button>
  );

  const sitemap = useMemo(
    () =>
      [
        <li key="item-home-0">
          <Link
            href={appConfig.header.customHomeUrl || '/'}
            aria-current={getAriaCurrent(appConfig.header.customHomeUrl || '/')}
            className={cn(
              buttonVariants({ variant: 'outline' }),
              'flex items-center gap-[5px]',
              newLayoutEnabled && '!bg-white',
            )}
          >
            <HomeIcon className="size-4" aria-hidden="true" />
            {t('header.home')}
          </Link>
        </li>,
        appConfig.header?.searchUrl ? (
          <li key="item-search-1">
            <Link
              href={appConfig.header.searchUrl}
              aria-current={getAriaCurrent(appConfig.header.searchUrl)}
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'flex items-center gap-[5px]',
                newLayoutEnabled && '!bg-white',
              )}
            >
              <Search className="size-4" aria-hidden="true" />
              {t('header.search')}
            </Link>
          </li>
        ) : null,
        appConfig.accessibility.fontSize.allowedValues.length > 1 ? (
          <li key="item-font-size-2" className="hidden h-full sm:flex">
            <FontSizeToggle />
          </li>
        ) : null,
        appConfig.featureFlags.showFeedbackButtonGlobal ? (
          <li key="item-feedback-3">
            <ReportButton
              customText={feedbackButtonLabel}
              className={newLayoutEnabled ? '!bg-white' : undefined}
            />
          </li>
        ) : null,
        ...appConfig.header.customMenu
          .filter((item) => item.href != null)
          .map((item) => (
            <li key={item.name}>
              <Link
                target={item.openInNewTab ? '_blank' : undefined}
                aria-label={
                  item.openInNewTab
                    ? `${item.name}${NEW_TAB_WARNING}`
                    : item.name
                }
                aria-current={getAriaCurrent(item.href)}
                href={item.href ?? ''}
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  newLayoutEnabled && '!bg-white',
                )}
              >
                {item.name}
                {item.openInNewTab && (
                  <span className="sr-only">{NEW_TAB_WARNING}</span>
                )}
              </Link>
            </li>
          )),
        showGuidesLink ? (
          <li key="item-guides-4">
            <Link
              href={withOptionalTrailingSlash('/guides')}
              aria-current={getAriaCurrent('/guides')}
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'flex items-center gap-[5px]',
                newLayoutEnabled && '!bg-white',
              )}
              data-testid="guides-link"
            >
              <FileDown className="size-4" aria-hidden="true" />
              {t('header.guides')}
            </Link>
          </li>
        ) : null,
        <LanguageSwitcher key="item-language-5" />,
        <li key="item-favorites-6">{myStuffButton}</li>,
        showPrintableDirectoriesLink ? (
          <li key="item-printable-directories-7">
            <Link
              href={withOptionalTrailingSlash('/directories')}
              aria-current={getAriaCurrent('/directories')}
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'flex items-center gap-[5px]',
                newLayoutEnabled && '!bg-white',
              )}
            >
              <BookOpen className="size-4" aria-hidden="true" />
              {t('header.printable_directories')}
            </Link>
          </li>
        ) : null,
        !requireAuthenticationForFavorites &&
        session.status === 'unauthenticated' ? (
          <li key="item-login-6">
            <Button
              className={cn(
                'flex items-center gap-[5px]',
                newLayoutEnabled && '!bg-white',
              )}
              variant="outline"
              data-testid="header-sign-in-btn"
              onClick={() => {
                const redirectTarget =
                  typeof window !== 'undefined'
                    ? `${window.location.pathname}${window.location.search}`
                    : '/';
                start();
                router.push(
                  withOptionalTrailingSlash(
                    `/auth/signin?redirect=${encodeURIComponent(redirectTarget)}`,
                  ),
                );
              }}
            >
              <LogIn className="size-4" aria-hidden="true" />
              {t('call_to_action.login')}
            </Button>
          </li>
        ) : null,
        session.status === 'authenticated' ? (
          <li key="item-logout-7">
            <Button
              className={cn(
                'flex items-center gap-[5px]',
                newLayoutEnabled && '!bg-white',
              )}
              variant="outline"
              onClick={() => {
                start();
                signOut({ redirect: true, callbackUrl: '/' });
              }}
            >
              <LogOut className="size-4" aria-hidden="true" />
              {t('header.log_out')}
            </Button>
          </li>
        ) : null,
        appConfig.header.safeExit?.enabled ? (
          <li key={SAFE_EXIT_KEY}>
            <SafeExitLink
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'flex items-center gap-1',
                v2 && QUICK_EXIT_CLASSNAME,
              )}
            />
          </li>
        ) : null,
      ].filter(Boolean),
    [
      appConfig.accessibility.fontSize.allowedValues.length,
      appConfig.header,
      appConfig.featureFlags.showFeedbackButtonGlobal,
      newLayoutEnabled,
      t,
      myStuffButton,
      v2,
      showPrintableDirectoriesLink,
      showGuidesLink,
      feedbackButtonLabel,
      getAriaCurrent,
      session.status,
      requireAuthenticationForFavorites,
      setDialogStore,
      router,
      start,
    ],
  );

  const mobileSitemap = v2
    ? sitemap.map((item) =>
        (item as { key?: string } | null)?.key === SAFE_EXIT_KEY ? (
          <li key={SAFE_EXIT_KEY} className="sr-only focus-within:not-sr-only">
            <SafeExitLink
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'flex items-center gap-1',
                QUICK_EXIT_CLASSNAME,
              )}
            />
          </li>
        ) : (
          item
        ),
      )
    : sitemap;

  return (
    <header
      id={HEADER_ID}
      className={cn(
        'z-[3] px-3 print:hidden',
        appConfig.header?.position === 'sticky' && 'sticky top-0',
        v2 &&
          'lg:max-xl:top-[calc(-1*var(--header-shrink,0px))] lg:max-xl:-mt-[var(--header-shrink,0px)]',
        PHONE_LOGO_BAR_STAYS
          ? 'max-md:[html[data-search-stuck]_&]:sticky max-md:[html[data-search-stuck]_&]:top-0 max-md:[html[data-search-stuck]_&]:z-40 max-md:[html[data-search-stuck]_&]:mb-[38px] max-md:[html[data-search-stuck]_&]:h-[39px] max-md:[html[data-search-stuck]_&]:overflow-hidden'
          : 'max-lg:[html[data-search-stuck]_&]:static',
        newLayoutEnabled
          ? 'py-[18px] lg:p-8'
          : 'border-b bg-white/95 shadow-xs backdrop-blur supports-[backdrop-filter]:bg-white/85',
      )}
    >
      <div
        className={cn(
          v2
            ? cn(
                'relative flex h-[76px] items-center justify-between gap-16 px-4 py-1.5 sm:gap-4 sm:px-6 sm:py-2',
                PHONE_LOGO_BAR_STAYS &&
                  'max-md:[html[data-search-stuck]_&]:h-[38px] max-md:[html[data-search-stuck]_&]:py-0',
              )
            : 'relative flex h-[104px] items-center justify-between gap-16 px-4 py-2 sm:gap-4 sm:px-6 sm:py-3',
          newLayoutEnabled &&
            'from-header-start to-header-end rounded-xl bg-gradient-to-r',
        )}
      >
        <div className="flex h-full items-center">
          <Link
            href={appConfig.header?.customHomeUrl || '/'}
            className={cn(
              'flex h-full cursor-pointer items-center',
              newLayoutEnabled && 'absolute -top-4 -left-4',
            )}
            aria-label={logoAlt}
          >
            {logoUrl && (
              <Image
                src={logoUrl}
                alt={logoAlt}
                width={400}
                height={100}
                className="max-h-full w-auto object-contain lg:max-w-[400px]"
              />
            )}
          </Link>
        </div>

        <nav
          id={HEADER_DESKTOP_ID}
          aria-label="Primary"
          className="z-[1] ml-auto hidden w-fit justify-end xl:flex"
        >
          <ul className="flex items-center gap-3 overflow-x-auto px-1 py-2 sm:px-2 [&_a[aria-current=page]]:border-primary [&_a[aria-current=page]]:bg-primary/5">
            {sitemap}
          </ul>
        </nav>

        <div
          id={HEADER_MOBILE_ID}
          className="flex w-full flex-1 items-center justify-end gap-3 xl:hidden"
        >
          {v2 && appConfig.header?.position === 'sticky' && (
            <SafeExitLink
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'hidden h-11 items-center gap-1 md:flex',
                QUICK_EXIT_CLASSNAME,
                HIDDEN_WHILE_HEADER_LEAVES,
                HIDDEN_UNDER_A_PANEL,
              )}
              testId="quick-exit-header"
            />
          )}
          <Sheet open={opened} onOpenChange={setOpened}>
            <SheetTrigger
              aria-label="Toggle navigation menu"
              className="focus-visible:ring-ring rounded-md transition-opacity hover:opacity-70 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              <AlignJustifyIcon
                className={cn('size-8', newLayoutEnabled && 'text-white')}
                aria-hidden="true"
              />
            </SheetTrigger>
            <SheetContent side={v2 ? 'right' : 'left'}>
              <SheetHeader>
                <SheetTitle>
                  <Link
                    href={appConfig.header?.customHomeUrl || '/'}
                    aria-label={logoAlt}
                  >
                    {logoUrl && (
                      <Image
                        src={logoUrl}
                        alt={logoAlt}
                        width={200}
                        height={64}
                        className="max-h-16 w-auto max-w-[200px] object-contain"
                      />
                    )}
                  </Link>
                </SheetTitle>
                <SheetDescription />
              </SheetHeader>
              <nav aria-label="Mobile primary">
                <a
                  href={`#${MAIN_CONTENT_ID}`}
                  className="focus:ring-ring sr-only rounded-md px-3 py-2 text-sm font-medium focus:not-sr-only focus:inline-flex focus:ring-2"
                >
                  Skip to content
                </a>
                <ul className="flex flex-col items-stretch gap-2 pt-4 [&>li>a]:h-11 [&>li>a]:w-full [&>li>a]:justify-start [&>li>a]:px-4 [&>li>a]:text-sm [&>li>a[aria-current=page]]:border-primary [&>li>a[aria-current=page]]:bg-primary/5 [&>li>button]:h-11 [&>li>button]:w-full [&>li>button]:justify-start [&>li>button[role=combobox]]:justify-between [&>li>button]:px-4 [&>li>button]:text-sm">
                  {mobileSitemap}
                </ul>
                <div
                  ref={setMenuToolsHost}
                  className="mt-4 flex flex-wrap gap-2 border-t pt-4 empty:hidden print:hidden"
                  data-testid="menu-tools"
                />
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
