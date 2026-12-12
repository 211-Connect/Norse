'use client';

import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

export function FoldToggle({
  count,
  open,
  listId,
  onToggle,
  moreLocations,
}: {
  count: number;
  open: boolean;
  listId: string;
  onToggle: () => void;
  moreLocations?: boolean;
}) {
  const { t } = useTranslation('page-search');

  return (
    <div className="flex flex-wrap items-baseline gap-x-1">
      <Button
        type="button"
        variant="link"
        className="h-auto p-0 text-sm font-medium"
        aria-expanded={open}
        aria-controls={listId}
        onClick={onToggle}
      >
        {open
          ? t('fold_hide', { defaultValue: 'Hide other locations' })
          : t('fold_show_more', {
              count,
              defaultValue: 'Show {{count}} more locations',
            })}
      </Button>
      {moreLocations && (
        <span className="text-muted-foreground text-sm">
          {t('fold_and_others', { defaultValue: 'and other locations' })}
        </span>
      )}
    </div>
  );
}

export function OtherLocationsNote() {
  const { t } = useTranslation('page-search');

  return (
    <p className="text-muted-foreground text-sm" data-testid="fold-locations">
      {t('fold_other_locations', { defaultValue: 'Also at other locations' })}
    </p>
  );
}
