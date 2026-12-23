'use client';

import { useEffect, useRef } from 'react';

import {
  AnalyticsEvent,
  AnalyticsTools,
  ResourceEntry,
  consumePendingResourceEntry,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';
import { fromSearch } from '@/app/(app)/shared/context/listing-analytics-context';
import { trackBrowserEvent } from '@/app/(app)/shared/lib/browser-events';
import type { CardEntry } from '@/app/(app)/shared/lib/nav-from/nav-from';

import { resourceViewEntry } from '../lib/resource-view-entry';

interface UseResourceViewTrackingArgs {
  resourceId: string;
  resourceTitle: string;
  tenantId: string;
  /** The result click that opened the page, from `nav-from`; `null` without one. */
  searchVisit?: { searchId: string; rank: number; entry: CardEntry } | null;
}

/** Whether this document has recorded a resource view: only its first can be `external`. */
let viewedInThisDocument = false;

/** The URL this document was loaded at, before any in-app navigation; `null` when unknown. */
function loadedUrl(): string | null {
  try {
    const [navigation] = performance.getEntriesByType('navigation');
    return navigation?.name ?? null;
  } catch {
    return null;
  }
}

export function useResourceViewTracking({
  resourceId,
  resourceTitle,
  tenantId,
  searchVisit = null,
}: UseResourceViewTrackingArgs): void {
  const firedRef = useRef(false);

  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;

    if (typeof window === 'undefined') return;

    // AnalyticsV2 first, so an Umami failure cannot lose it. The address is read before the cleanup
    // below removes the share link's `entry=shared`.
    const href = window.location.href;
    trackBrowserEvent({
      event: 'resource_viewed',
      serviceAtLocationId: resourceId,
      entry: resourceViewEntry({
        cardEntry: searchVisit?.entry,
        url: href,
        referrer: document.referrer,
        loadedUrl: loadedUrl(),
        firstView: !viewedInThisDocument,
      }),
      ...fromSearch(searchVisit?.searchId, searchVisit?.rank),
    });
    viewedInThisDocument = true;

    trackEvent(AnalyticsEvent.ResourceViewed, AnalyticsTools.Umami, {
      entry: consumePendingResourceEntry(resourceId) ?? ResourceEntry.DeepLink,
      resourceId,
      resourceTitle,
      tenantId,
    });

    try {
      const url = new URL(href);
      if (url.searchParams.has('entry')) {
        url.searchParams.delete('entry');
        const cleaned = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState(window.history.state, '', cleaned);
      }
    } catch {
      // best-effort URL cleanup; never block analytics on URL parsing errors
    }
    // Once per page: firedRef keeps a re-render with new props from sending it again.
  }, [resourceId, resourceTitle, tenantId, searchVisit]);
}
