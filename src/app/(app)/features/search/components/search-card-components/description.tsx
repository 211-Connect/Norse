'use client';

import { cn } from '@/app/(app)/shared/lib/utils';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { Datum } from '../../../resource/components/datum';
import { useCardOpen } from '../../hooks/useCardOpen';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';

export function DescriptionComponent({ result }: SearchCardComponentProps) {
  const description = result?.summary ?? result.description;
  const compact = useCompactCard();
  const appConfig = useAppConfig();
  const textSize = appConfig.featureFlags.enableV2Api
    ? 'text-[0.9625rem]'
    : undefined;
  const [isCardOpen] = useCardOpen(result._id);

  if (!description) {
    return null;
  }

  if (!compact)
    return <Datum description={description} descriptionClassName={textSize} />;

  return (
    <div
      data-testid="card-description"
      className={cn(!isCardOpen && 'line-clamp-2')}
    >
      <Datum
        description={description}
        className="py-0"
        descriptionClassName={textSize}
      />
    </div>
  );
}
