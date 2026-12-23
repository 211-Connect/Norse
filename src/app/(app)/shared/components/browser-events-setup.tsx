'use client';

import { useEffect } from 'react';

import { startBrowserEvents } from '../lib/browser-events';

/**
 * Switches the AnalyticsV2 browser event queue on or off for this page load (ISS-3172). The root layout
 * renders it with `enabled` from `ANALYTICS_V2_BROWSER_EVENTS`. Events tracked before its effect runs (the
 * page's own mount effects) wait in the queue; off, they are dropped and the page sends no requests.
 */
export function BrowserEventsSetup({ enabled }: { enabled: boolean }) {
  useEffect(() => startBrowserEvents(enabled), [enabled]);
  return null;
}
