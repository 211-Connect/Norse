'use client';

import { useTranslation } from 'react-i18next';

export function FoldToggle({
  count,
  open,
  listId,
  onToggle,
  samePlace,
}: {
  count: number;
  open: boolean;
  listId: string;
  onToggle: () => void;
  samePlace?: boolean;
}) {
  const { t } = useTranslation('page-search');

  return (
    <div>
      <button
        type="button"
        className="text-primary inline-flex min-h-6 items-center text-sm font-semibold underline-offset-4 hover:underline"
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
                defaultValue:
                  'Plus {{count}} more services at different locations',
              })}
      </button>
    </div>
  );
}
