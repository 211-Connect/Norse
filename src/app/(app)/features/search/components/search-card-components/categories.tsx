'use client';

import { isV2Enabled } from '@/app/(app)/features/search/v2/enabled';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { CategoriesComponent as ResourceCategoriesComponent } from '../../../resource/components/resource-components';
import { SearchCardComponentProps } from './types';

export function CategoriesComponent({ result }: SearchCardComponentProps) {
  const resource = { categories: result?.taxonomies };
  const grouped = isV2Enabled(useAppConfig());
  return <ResourceCategoriesComponent resource={resource} grouped={grouped} />;
}
