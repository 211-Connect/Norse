'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { Provider as JotaiProvider } from 'jotai';
import { SessionProvider } from 'next-auth/react';
import NextTopLoader from 'nextjs-toploader';

import { AppConfigProvider } from '../context/app-config-provider';
import { PrevUrlProvider } from '../context/prev-url-provider';
import { ViewModeProvider } from '../context/view-mode-provider';
import { withOptionalCustomBasePath } from '../lib/utils';
import { GlobalAtomsHydration } from './global-atoms-hydration';
import { PageView } from './page-view';
import { getQueryClient } from './query-client';
import { UserCoordsSync } from './user-coords-sync';

export function Providers({ appConfig, children, device, fontSize, session }) {
  const queryClient = getQueryClient();

  return (
    <SessionProvider
      basePath={withOptionalCustomBasePath('/api/auth')}
      session={session}
    >
      <QueryClientProvider client={queryClient}>
        <AppConfigProvider value={appConfig}>
          <JotaiProvider>
            <GlobalAtomsHydration device={device} fontSize={fontSize}>
              <ViewModeProvider>
                <PrevUrlProvider>
                  <NextTopLoader
                    color="hsl(var(--primary))"
                    showSpinner={false}
                    height={2}
                    crawlSpeed={25}
                    speed={100}
                    template='<div class="bar" role="bar" aria-hidden="true" data-testid="toploader-bar"><div class="peg"></div></div>'
                  />
                  <PageView />
                  <UserCoordsSync />
                  {children}
                </PrevUrlProvider>
              </ViewModeProvider>
            </GlobalAtomsHydration>
          </JotaiProvider>
        </AppConfigProvider>
      </QueryClientProvider>
    </SessionProvider>
  );
}
