'use client';

import { ReactNode, useContext } from 'react';

import { appConfigContext } from '@/app/(app)/shared/context/app-config-context';
import { getPhoneHref } from '@/app/(app)/shared/utils/phone';

import { trackHotlineClick, type HotlinePlace } from '../v2/v2-analytics';

export function DialButton({
  number,
  children,
  className,
  ariaLabel,
  testId,
  track,
  describedBy,
}: {
  number: string;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
  testId?: string;
  track?: HotlinePlace;
  describedBy?: string;
}) {
  const tenantHotlines = useContext(appConfigContext)?.search?.hotlines;
  return (
    <a
      href={getPhoneHref(number) || `tel:${number}`}
      className={className}
      aria-label={ariaLabel}
      aria-describedby={describedBy}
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
