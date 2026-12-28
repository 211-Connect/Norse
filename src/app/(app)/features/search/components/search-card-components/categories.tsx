'use client';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useSignedIn } from '@/app/(app)/shared/context/view-mode-provider';

import { CategoriesComponent as ResourceCategoriesComponent } from '../../../resource/components/resource-components';
import { useCardOpen } from '../../hooks/useCardOpen';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';

export function CategoriesComponent({ result }: SearchCardComponentProps) {
  const resource = { categories: result?.taxonomies };
  const grouped = useAppConfig().featureFlags.enableV2Api === true;
  const compact = useCompactCard();
  const signedIn = useSignedIn();
  const [isCardOpen] = useCardOpen(result._id);
  return (
    <ResourceCategoriesComponent
      resource={resource}
      grouped={grouped}
      clampRows={compact && !isCardOpen}
      oneRow={grouped && !signedIn}
    />
  );
}
