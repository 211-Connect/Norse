'use client';

import { TmpCookiesObj } from 'cookies-next';
import { PropsWithChildren } from 'react';

import { ErrorBoundary } from '@/app/(app)/features/error/components/error-boundary';

import { useAppConfig } from '../hooks/use-app-config';
import TranslationsProvider from '../i18n/TranslationsProvider';
import { MAIN_CONTENT_ID } from '../lib/constants';
import { DynamicHeightListener } from './dynamic-height-listener';
import { Footer } from './footer';
import { GlobalDialogs } from './global-dialogs/global-dialogs';
import { Header } from './header';
import { SkipToContent } from './skip-to-content';
import { MatomoTagManagerScript } from './matomo-tag-manager-script';
import { QuickExitButton } from './quick-exit-button';
import { PageSearchState, SearchStateSync } from './search-state-sync';
import { SyncLocalFavoritesOnAuthEffect } from './sync-local-favorites-on-auth-effect';
import { Toaster } from './ui/sonner';
import { UmamiScript } from './umami-script';
import { ArcjetScript } from './arcjet-script';

interface PageWrapperProps {
  cookies?: TmpCookiesObj;
  translationData: {
    i18nNamespaces: string[];
    locale: string;
    resources: any;
  };
  /** The page URL's search, used to reset the header search form. */
  search?: PageSearchState;
  nonce?: string;
}

export const PageWrapper = ({
  children,
  cookies = {},
  search,
  translationData,
  nonce,
}: PropsWithChildren<PageWrapperProps>) => {
  const appConfig = useAppConfig();

  return (
    <TranslationsProvider
      namespaces={translationData.i18nNamespaces}
      locale={translationData.locale}
      resources={translationData.resources}
    >
      <SyncLocalFavoritesOnAuthEffect />
      {/* Before <Header>: on the first render it seeds the atom the header reads. */}
      <SearchStateSync cookies={cookies} search={search} />
      <ErrorBoundary>
        <SkipToContent />
        <Header />
        {appConfig.featureFlags.enableV2Api && <QuickExitButton />}
        <main id={MAIN_CONTENT_ID} className="flex flex-1 flex-col">
          {children}
        </main>
        <Footer />
        <GlobalDialogs />
        <Toaster />
        <MatomoTagManagerScript
          matamoContainerUrl={appConfig.matomoContainerUrl}
          nonce={nonce}
        />
        <UmamiScript
          scriptUrl={process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL}
          websiteId={appConfig.umamiWebsiteId}
          nonce={nonce}
        />
        <ArcjetScript
          scriptUrl={process.env.NEXT_PUBLIC_ARCJET_SCRIPT_URL}
          nonce={nonce}
        />
        <DynamicHeightListener />
      </ErrorBoundary>
    </TranslationsProvider>
  );
};
