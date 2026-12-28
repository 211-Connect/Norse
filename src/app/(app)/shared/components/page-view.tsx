'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useMemo } from 'react';

import { useAppConfig } from '../hooks/use-app-config';
import { useClientSearchParams } from '../hooks/use-client-search-params';
import { trackBrowserEvent } from '../lib/browser-events';
import { createPageViewEvent } from '../lib/google-tag-manager';
import { pageStorage, visitLinkFor } from '../lib/visit-link';

export function PageView() {
  const pathName = usePathname();
  const appConfig = useAppConfig();
  const { stringifiedSearchParams } = useClientSearchParams();

  // Combine pathname and query string so this recomputes on every search,
  // not just when navigating to a different route.
  const path = useMemo(
    () => `${pathName}${stringifiedSearchParams}`,
    [pathName, stringifiedSearchParams],
  );

  // Handle page views and fire event to event hub handlers
  useEffect(() => {
    createPageViewEvent({ url: window.location.href }, appConfig.sessionId);
  }, [path, appConfig.sessionId]);

  // AnalyticsV2 visit_link: once per session, the first page of it (docs/analytics-events.md). Only
  // while browser events are on: otherwise the browser would keep a visitorId that is never sent.
  useEffect(() => {
    if (!appConfig.analyticsV2BrowserEvents) return;
    const visitLink = visitLinkFor(appConfig.sessionId, pageStorage());
    if (visitLink) trackBrowserEvent(visitLink);
  }, [appConfig.sessionId, appConfig.analyticsV2BrowserEvents]);

  return null;
}
