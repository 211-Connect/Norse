'use client';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { CategoriesComponent as ResourceCategoriesComponent } from '../../../resource/components/resource-components';
import { useCompactCard } from './compact-card-context';
import { SearchCardComponentProps } from './types';

export function CategoriesComponent({ result }: SearchCardComponentProps) {
  const resource = { categories: result?.taxonomies };
  const grouped = useAppConfig().featureFlags.enableV2Api === true;
  const compact = useCompactCard();
  return (
    <ResourceCategoriesComponent
      resource={resource}
      grouped={grouped}
      clampRows={compact}
    />
  );
}
