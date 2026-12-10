'use client';

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { categorySearchHref } from '@/app/(app)/features/search/utils/handBuiltSearchLinks';
import { Link } from '@/app/(app)/shared/components/link';
import { Badge, badgeVariants } from '@/app/(app)/shared/components/ui/badge';
import { Typography } from '@/app/(app)/shared/components/ui/typography';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { cn } from '@/app/(app)/shared/lib/utils';
import { Resource, Taxonomy } from '@/types/resource';

export function CategoriesComponent({
  resource,
  asLinks = true,
}: {
  resource: Pick<Resource, 'categories'>;
  /** Each taxonomy links to a search for it; false shows plain badges. */
  asLinks?: boolean;
}) {
  const { t } = useTranslation('page-resource');
  const appConfig = useAppConfig();

  const categories = useMemo(() => {
    return (resource.categories ?? []).filter(
      (el: Taxonomy) => el?.name && el?.code,
    );
  }, [resource.categories]);

  if (categories.length === 0) {
    return null;
  }

  return (
    <div>
      <Typography variant="label" size="sm" as="h3">
        {appConfig.resource.categoriesText || t('categories_title')}
      </Typography>
      <div className="flex flex-wrap gap-1">
        {categories.map((el: Taxonomy) => {
          return asLinks && el.code && el.name ? (
            <Link
              key={el?.code}
              className={cn(badgeVariants(), 'hover:underline')}
              href={categorySearchHref(el.code, el.name)}
              prefetch={false}
            >
              {el?.name}
            </Link>
          ) : (
            <Badge key={el?.code}>{el?.name}</Badge>
          );
        })}
      </div>
    </div>
  );
}

export function CategoriesPlainComponent({
  resource,
}: {
  resource: Pick<Resource, 'categories'>;
}) {
  return <CategoriesComponent resource={resource} asLinks={false} />;
}
