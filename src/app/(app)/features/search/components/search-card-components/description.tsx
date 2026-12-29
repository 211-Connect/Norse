'use client';

import { useTranslation } from 'react-i18next';

import { cn } from '@/app/(app)/shared/lib/utils';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useSignedIn } from '@/app/(app)/shared/context/view-mode-provider';

import { Datum } from '../../../resource/components/datum';
import { ClampedText } from './clamped-text';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';

export function DescriptionComponent({ result }: SearchCardComponentProps) {
  const description = result?.summary ?? result.description;
  const compact = useCompactCard();
  const appConfig = useAppConfig();
  const signedIn = useSignedIn();
  const { t } = useTranslation('common');
  const v2 = appConfig.featureFlags.enableV2Api;
  const textSize = v2
    ? cn('text-[0.9625rem]', compact && !signedIn && 'text-sm')
    : undefined;

  if (!description) {
    return null;
  }

  if (!compact)
    return <Datum description={description} descriptionClassName={textSize} />;

  return (
    <ClampedText
      lines={4}
      text={description}
      testId="card-description"
      subject={t('call_to_action.of_description', {
        defaultValue: 'of the description',
      })}
    >
      {(clamp) => (
        <Datum
          description={description}
          className="py-0"
          descriptionClassName={cn(textSize, clamp)}
        />
      )}
    </ClampedText>
  );
}
