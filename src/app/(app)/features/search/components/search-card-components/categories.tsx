'use client';

import { Check } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { categorySearchHref } from '@/app/(app)/features/search/utils/handBuiltSearchLinks';
import { Link } from '@/app/(app)/shared/components/link';
import { Badge, badgeVariants } from '@/app/(app)/shared/components/ui/badge';
import { Typography } from '@/app/(app)/shared/components/ui/typography';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useFlag } from '@/app/(app)/shared/hooks/use-flag';
import { cn } from '@/app/(app)/shared/lib/utils';

import { chipsOf, VISIBLE_NEEDS } from '../../v2/card-needs';
import { SearchCardComponentProps } from './types';

export function CategoriesComponent({
  result,
  matchedNeeds,
}: SearchCardComponentProps) {
  const { t } = useTranslation('page-resource');
  const appConfig = useAppConfig();
  const turnIntoLinks = useFlag('turnResourceCardTaxonomiesIntoLinks');
  const [expanded, setExpanded] = useState(false);
  const listId = useId();

  const chips = useMemo(
    () => chipsOf(result?.taxonomies, matchedNeeds),
    [result?.taxonomies, matchedNeeds],
  );
  if (chips.length === 0) return null;

  const visible = expanded ? chips : chips.slice(0, VISIBLE_NEEDS);
  const hidden = chips.length - VISIBLE_NEEDS;

  return (
    <div data-testid="card-needs">
      <Typography variant="label" size="sm" as="h3">
        {appConfig.resource.categoriesText || t('categories_title')}
      </Typography>
      <div id={listId} className="flex flex-wrap gap-1">
        {visible.map((chip) =>
          chip.matched ? (
            <Badge
              key={chip.code}
              variant="default"
              className="gap-1 border-green-700/40 bg-green-100 font-medium text-green-900"
              data-testid="matched-need"
            >
              <Check className="size-3" aria-hidden="true" />
              <span className="sr-only">Matches your need: </span>
              {chip.name}
            </Badge>
          ) : turnIntoLinks ? (
            <Link
              key={chip.code}
              className={cn(badgeVariants(), 'hover:underline')}
              href={categorySearchHref(chip.code, chip.name)}
              prefetch={false}
            >
              {chip.name}
            </Link>
          ) : (
            <Badge key={chip.code}>{chip.name}</Badge>
          ),
        )}
        {hidden > 0 && (
          <button
            type="button"
            className={cn(
              badgeVariants({ variant: 'outline' }),
              'min-h-6 cursor-pointer hover:underline',
            )}
            aria-expanded={expanded}
            aria-controls={listId}
            data-testid="needs-toggle"
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded ? 'Show fewer' : `+${hidden} more`}
          </button>
        )}
      </div>
    </div>
  );
}
