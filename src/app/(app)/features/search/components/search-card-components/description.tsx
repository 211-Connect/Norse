'use client';

import { cn } from '@/app/(app)/shared/lib/utils';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useSignedIn } from '@/app/(app)/shared/context/view-mode-provider';

import { Datum } from '../../../resource/components/datum';
import { useCardClamp } from '../../hooks/useCardClamp';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';
import { cardDescription } from '@/app/(app)/features/search/utils/card-description';

export function DescriptionComponent({ result }: SearchCardComponentProps) {
  const description = cardDescription(result);
  const compact = useCompactCard();
  const appConfig = useAppConfig();
  const signedIn = useSignedIn();
  const clamp = useCardClamp(result._id, 4);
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
    <div data-testid="card-description">
      <Datum
        description={description}
        className="py-0"
        descriptionClassName={cn(textSize, clamp)}
      />
    </div>
  );
}
