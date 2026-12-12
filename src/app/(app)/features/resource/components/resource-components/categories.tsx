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

import {
  isLongList,
  limitList,
  splitAudienceTerms,
} from '../../utils/category-groups';
import { LabeledLine } from './labeled-line';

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
  const long = grouped && (isLongList(services) || isLongList(audiences));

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
        {list.hidden > 0 && <span className="text-sm">…</span>}
      </div>
      {people.shown.length > 0 && (
        <LabeledLine
          label={t('categories_for', { defaultValue: 'For:' })}
          items={people.shown.map((el: Taxonomy) => ({
            key: el.code ?? '',
            name: el.name ?? '',
          }))}
          truncated={people.hidden > 0}
          testId="categories-audiences"
        />
      )}
      {long && (
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-11 p-0 text-sm font-medium"
          data-testid="categories-see-more"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded
            ? t('categories_show_less', { defaultValue: 'Show less' })
            : t('categories_show_more', { defaultValue: 'Show more' })}
        </Button>
      )}
    </div>
  );
}
