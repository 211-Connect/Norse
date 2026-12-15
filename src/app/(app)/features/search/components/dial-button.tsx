'use client';

import { AnchorHTMLAttributes, ReactNode, forwardRef, useContext } from 'react';

import { appConfigContext } from '@/app/(app)/shared/context/app-config-context';
import { getPhoneHref } from '@/app/(app)/shared/utils/phone';

import { trackHotlineClick, type HotlinePlace } from '../v2/v2-analytics';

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
