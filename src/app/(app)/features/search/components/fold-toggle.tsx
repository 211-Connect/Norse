'use client';

import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

export function FoldToggle({
  count,
  open,
  listId,
  onToggle,
  moreLocations,
  samePlace,
}: {
  count: number;
  open: boolean;
  listId: string;
  onToggle: () => void;
  moreLocations?: boolean;
  samePlace?: boolean;
}) {
  const { t } = useTranslation('page-search');

  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <Button
        type="button"
        variant="outline"
        className="border-primary text-primary hover:bg-primary/10 hover:text-primary h-auto min-h-11 rounded-full px-4 text-sm font-semibold"
        aria-expanded={open}
        aria-controls={listId}
        onClick={onToggle}
      >
        {open
          ? t('fold_hide', { defaultValue: 'Hide' })
          : samePlace
            ? t('fold_more_here', {
                count,
                defaultValue: '+{{count}} more at this place',
              })
            : t('fold_more_locations', {
                count,
                defaultValue: '+{{count}} more locations',
              })}
      </Button>
      {moreLocations && (
        <span className="text-muted-foreground text-sm">
          {t('fold_and_others', { defaultValue: 'and others' })}
        </span>
      )}
    </div>
  );
}
