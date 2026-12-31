'use client';

import { useTranslation } from 'react-i18next';
import { LogOut } from 'lucide-react';

import { useAppConfig } from '../hooks/use-app-config';
import { AnalyticsEvent, AnalyticsTools, trackEvent } from '../lib/analytics';
import { trackBrowserEventNow } from '../lib/browser-events';
import { Link } from './link';

export const QUICK_EXIT_CLASSNAME =
  'border-red-700 bg-red-700 text-white hover:bg-red-800 hover:text-white';

export function SafeExitLink({
  className,
  testId,
}: {
  className?: string;
  testId?: string;
}) {
  const { t } = useTranslation('common');
  const safeExit = useAppConfig().header.safeExit;
  if (!safeExit?.enabled) return null;
  const newTab = safeExit.target === '_blank';

  return (
    <Link
      target={safeExit.target}
      href={safeExit.url ?? '#'}
      onClick={() => {
        trackEvent(AnalyticsEvent.SafeExitClick, AnalyticsTools.Umami);
        // The page is left at once: sent now with sendBeacon, not after the queue's wait.
        trackBrowserEventNow({ event: 'safe_exit_click' });
      }}
      aria-label={
        newTab
          ? `${safeExit.text} ${t('ui.new_tab', '(opens in a new tab)')}`
          : safeExit.text
      }
      className={className}
      data-testid={testId}
      {...{ 'data-quick-exit': '' }}
    >
      {safeExit.text}
      <LogOut className="size-4" aria-hidden="true" />
      {newTab && (
        <span className="sr-only">
          {t('ui.new_tab', '(opens in a new tab)')}
        </span>
      )}
    </Link>
  );
}
