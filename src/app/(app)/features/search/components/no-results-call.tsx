import { ReactNode } from 'react';

import { LocalizedLink } from '@/app/(app)/shared/components/LocalizedLink';
import { getPhoneHref } from '@/app/(app)/shared/utils/phone';

import { DialButton } from './dial-button';

export function NoResultsCall({
  number,
  v2,
  className,
  children,
}: {
  number: string;
  v2: boolean;
  className?: string;
  children: ReactNode;
}) {
  if (!v2) {
    return (
      <LocalizedLink href={getPhoneHref(number)} className={className}>
        {children}
      </LocalizedLink>
    );
  }
  return (
    <DialButton number={number} testId="no-results-call" className={className}>
      {children}
    </DialButton>
  );
}
