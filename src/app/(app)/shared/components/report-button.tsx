'use client';

import { TriangleAlert } from 'lucide-react';
import type { SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '../hooks/use-app-config';
import { NEW_TAB_WARNING } from '../lib/constants';
import { cn } from '../lib/utils';
import { buttonVariants } from './ui/button';

function reportUrl(feedbackUrl: string, pageUrl: string): string {
  const currentUrl = new URL(feedbackUrl);
  const baseUrl = currentUrl.toString().split('?')[0];
  const urlParams = new URLSearchParams(currentUrl.searchParams);

  urlParams.set('referring_url', pageUrl);

  return `${baseUrl}?${urlParams.toString()}`;
}

export function ReportButton({
  className,
  customText,
}: {
  className?: string;
  customText?: string;
}) {
  const appConfig = useAppConfig();
  const { t } = useTranslation('page-resource');
  const feedbackUrlValue = appConfig?.header?.feedbackUrl;
  const linkText = customText || t('report');

  if (!feedbackUrlValue) {
    return null;
  }

  const sendCurrentPage = (event: SyntheticEvent<HTMLAnchorElement>) => {
    event.currentTarget.href = reportUrl(
      feedbackUrlValue,
      window.location.href,
    );
  };

  return (
    <a
      href={feedbackUrlValue}
      onPointerDown={sendCurrentPage}
      onFocus={sendCurrentPage}
      onClick={sendCurrentPage}
      onAuxClick={sendCurrentPage}
      onContextMenu={sendCurrentPage}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${linkText}${NEW_TAB_WARNING}`}
      className={cn(
        buttonVariants({ variant: 'outline' }),
        'flex gap-1',
        className,
      )}
    >
      <TriangleAlert className="size-4" aria-hidden="true" />
      {linkText}
    </a>
  );
}
