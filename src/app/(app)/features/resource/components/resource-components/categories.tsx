'use client';

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { categorySearchHref } from '@/app/(app)/features/search/utils/handBuiltSearchLinks';
import { Link } from '@/app/(app)/shared/components/link';
import { Badge, badgeVariants } from '@/app/(app)/shared/components/ui/badge';
import { Button } from '@/app/(app)/shared/components/ui/button';
import { Typography } from '@/app/(app)/shared/components/ui/typography';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useFlag } from '@/app/(app)/shared/hooks/use-flag';
import { cn } from '@/app/(app)/shared/lib/utils';
import { Resource, Taxonomy } from '@/types/resource';

import { limitList, splitAudienceTerms } from '../../utils/category-groups';

export function CategoriesComponent({
  resource,
  grouped = false,
}: {
  resource: Pick<Resource, 'categories'>;
  grouped?: boolean;
}) {
  const { t } = useTranslation('page-resource');
  const appConfig = useAppConfig();
  const turnResourceCardTaxonomiesIntoLinks = useFlag(
    'turnResourceCardTaxonomiesIntoLinks',
  );

  const categories = useMemo(() => {
    return (resource.categories ?? []).filter(
      (el: Taxonomy) => el?.name && el?.code,
    );
  }, [resource.categories]);

  const [expanded, setExpanded] = useState(false);
  const { services, audiences } = grouped
    ? splitAudienceTerms(categories)
    : { services: categories, audiences: [] };
  const list = grouped
    ? limitList(services, expanded)
    : { shown: services, hidden: 0 };
  const people = limitList(audiences, expanded);
  const hidden = list.hidden + people.hidden;

  if (categories.length === 0) {
    return null;
  }

  return (
    <div>
      <Typography variant="label" size="sm" as="h3">
        {appConfig.resource.categoriesText || t('categories_title')}
      </Typography>
      <div className="flex flex-wrap gap-1">
        {list.shown.map((el: Taxonomy) => {
          return turnResourceCardTaxonomiesIntoLinks && el.code && el.name ? (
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
      {people.shown.length > 0 && (
        <p className="mt-1 text-sm" data-testid="categories-audiences">
          <span className="font-semibold">
            {t('categories_for', { defaultValue: 'For:' })}
          </span>{' '}
          {people.shown.map((el: Taxonomy) => el.name).join(', ')}
        </p>
      )}
      {hidden > 0 && (
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-11 p-0 text-sm font-medium"
          data-testid="categories-see-more"
          onClick={() => setExpanded(true)}
        >
          {t('categories_see_more', {
            total: hidden,
            defaultValue: 'See more ({{total}})',
          })}
        </Button>
      )}
    </div>
  );
}
