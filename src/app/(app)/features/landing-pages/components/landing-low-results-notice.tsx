'use client';

import { MapPin, XIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import {
  Alert,
  AlertDescription,
} from '@/app/(app)/shared/components/ui/alert';
import { Button } from '@/app/(app)/shared/components/ui/button';
import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';

import { LOW_RESULTS_PARAM } from '../lib/search';

/**
 * The note on a bigger-area page after a low-results redirect
 * (docs/landing-pages.md, "Coverage"): says why the visitor is here, sends
 * `landing_low_results_redirect` once, and drops `from` from the address so
 * a reload or a shared link shows the plain page.
 */
export function LandingLowResultsNotice({
  message,
  dismissLabel,
  event,
}: {
  message: string;
  dismissLabel: string;
  event: Record<string, string>;
}) {
  const [open, setOpen] = useState(true);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    trackEvent(
      AnalyticsEvent.LandingLowResultsRedirect,
      AnalyticsTools.Umami,
      event,
    );
    const url = new URL(window.location.href);
    if (url.searchParams.has(LOW_RESULTS_PARAM)) {
      url.searchParams.delete(LOW_RESULTS_PARAM);
      window.history.replaceState(window.history.state, '', url);
    }
  }, [event]);

  if (!open) return null;
  return (
    <Alert
      role="status"
      data-testid="landing-low-results-notice"
      className="border-primary/40 flex items-start gap-3 print:hidden"
    >
      {/* Wrapped: Alert absolutely positions a direct svg child. */}
      <span className="text-primary mt-0.5 shrink-0">
        <MapPin className="size-4" aria-hidden="true" />
      </span>
      <AlertDescription className="flex-1">{message}</AlertDescription>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="-mt-1.5 -mr-2 size-8 shrink-0"
        onClick={() => setOpen(false)}
        aria-label={dismissLabel}
      >
        <XIcon className="size-4" aria-hidden="true" />
      </Button>
    </Alert>
  );
}
