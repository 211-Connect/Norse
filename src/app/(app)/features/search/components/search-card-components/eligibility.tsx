'use client';

import { UserRound } from 'lucide-react';

import { EligibilityComponent as ResourceEligibilityComponent } from '../../../resource/components/resource-components';
import { useCardClamp } from '../../hooks/useCardClamp';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';

export function EligibilityComponent({ result }: SearchCardComponentProps) {
  const compact = useCompactCard();
  const clamp = useCardClamp(result._id, 3);
  const field = (descriptionClassName?: string) => (
    <ResourceEligibilityComponent
      resource={result}
      iconColor="text-destructive"
      withPadding={false}
      icon={compact ? UserRound : undefined}
      descriptionClassName={descriptionClassName}
    />
  );

  if (!compact) return field();
  if (!result.eligibility) return null;

  return <div data-testid="card-eligibility">{field(clamp)}</div>;
}
