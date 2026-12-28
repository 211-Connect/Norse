'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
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
  clampRows = false,
  oneRow = false,
}: {
  resource: Pick<Resource, 'categories'>;
  grouped?: boolean;
  clampRows?: boolean;
  oneRow?: boolean;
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
  const [overflows, setOverflows] = useState(false);
  const chipsRef = useRef<HTMLDivElement>(null);
  const overflowsRef = useRef(false);
  const { services, audiences } = grouped
    ? splitAudienceTerms(categories)
    : { services: categories, audiences: [] };
  const list =
    grouped && !clampRows
      ? limitList(services, expanded)
      : { shown: services, hidden: 0 };
  const people = limitList(audiences, expanded);
  const long = clampRows
    ? overflows || expanded
    : grouped && (isLongList(services) || isLongList(audiences));
  const clipped = clampRows && !expanded;
  const chipNames = services.map((el: Taxonomy) => el.name).join('\n');

  useEffect(() => {
    const chips = chipsRef.current;
    if (!clampRows || !chips || expanded) return;
    const measure = () => {
      if (!chips.clientHeight) return;
      const next = chips.scrollHeight > chips.clientHeight + 1;
      if (next === overflowsRef.current) return;
      overflowsRef.current = next;
      setOverflows(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(chips);
    return () => observer.disconnect();
  }, [clampRows, expanded, chipNames]);

  if (categories.length === 0) {
    return null;
  }

  return (
    <div>
      <Typography variant="label" size="sm" as="h3">
        {appConfig.resource.categoriesText || t('categories_title')}
      </Typography>
      <div
        ref={chipsRef}
        className={cn(
          'flex flex-wrap gap-1',
          oneRow && '*:block *:max-w-full *:truncate',
          clipped && 'overflow-hidden',
          clipped && (oneRow ? 'max-h-6' : 'max-h-14'),
        )}
      >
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
