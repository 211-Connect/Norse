'use client';

import { ReactNode, useContext } from 'react';

import { appConfigContext } from '@/app/(app)/shared/context/app-config-context';
import { getPhoneHref } from '@/app/(app)/shared/utils/phone';

import { trackHotlineClick, type HotlinePlace } from '../v2/v2-analytics';

/** The one place a hotline or help-line number becomes a control: a `tel:` link. */
export function DialButton({
  number,
  children,
  className,
  ariaLabel,
  testId,
  track,
}: {
  number: string;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
  testId?: string;
  /** The v2 emergency UI sets this: a click sends `v2_hotline_click` with the place. */
  track?: HotlinePlace;
}) {
  const tenantHotlines = useContext(appConfigContext)?.search?.hotlines;
  return (
    <a
      href={getPhoneHref(number) || `tel:${number}`}
      className={className}
      aria-label={ariaLabel}
      data-testid={testId}
      onClick={
        track
          ? () => trackHotlineClick(number, track, tenantHotlines)
          : undefined
      }
    >
      {children}
    </a>
  );
}
