'use client';

import { AnchorHTMLAttributes, ReactNode, forwardRef, useContext } from 'react';

import { appConfigContext } from '@/app/(app)/shared/context/app-config-context';
import { getPhoneHref } from '@/app/(app)/shared/utils/phone';

import { dialDigits } from '@/utils/emergency-hotlines';
import { trackHotlineClick, type HotlinePlace } from '../v2/v2-analytics';

const HOTLINE_TONES: Record<string, string> = {
  '911':
    'border-red-300 bg-red-100 text-red-800 hover:bg-red-200 focus-visible:ring-red-700',
  '988':
    'border-orange-300 bg-orange-100 text-orange-900 hover:bg-orange-200 focus-visible:ring-orange-800',
};

export const hotlineTone = (number: string): string =>
  HOTLINE_TONES[dialDigits(number)] ??
  'border-control-border bg-white text-gray-800 hover:bg-gray-50 focus-visible:ring-gray-700';

type DialButtonProps = {
  number: string;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
  testId?: string;
  track?: HotlinePlace;
  describedBy?: string;
} & Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  | 'href'
  | 'children'
  | 'className'
  | 'aria-label'
  | 'aria-describedby'
  | 'data-testid'
>;

export const DialButton = forwardRef<HTMLAnchorElement, DialButtonProps>(
  function DialButton(
    {
      number,
      children,
      className,
      ariaLabel,
      testId,
      track,
      describedBy,
      onClick,
      ...rest
    },
    ref,
  ) {
    const tenantHotlines = useContext(appConfigContext)?.search?.hotlines;
    return (
      <a
        {...rest}
        ref={ref}
        href={getPhoneHref(number) || `tel:${number}`}
        className={className}
        aria-label={ariaLabel}
        aria-describedby={describedBy ?? rest['aria-describedby']}
        data-testid={testId}
        onClick={(e) => {
          onClick?.(e);
          if (track) trackHotlineClick(number, track, tenantHotlines);
        }}
      >
        {children}
      </a>
    );
  },
);

DialButton.displayName = 'DialButton';
