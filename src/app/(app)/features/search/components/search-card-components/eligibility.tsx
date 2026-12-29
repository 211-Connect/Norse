'use client';

import { UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EligibilityComponent as ResourceEligibilityComponent } from '../../../resource/components/resource-components';
import { ClampedText } from './clamped-text';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';

export function EligibilityComponent({ result }: SearchCardComponentProps) {
  const compact = useCompactCard();
  const { t } = useTranslation('common');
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

  return (
    <ClampedText
      lines={3}
      text={result.eligibility}
      testId="card-eligibility"
      subject={t('call_to_action.of_eligibility', {
        defaultValue: 'of the eligibility',
      })}
    >
      {field}
    </ClampedText>
  );
}
