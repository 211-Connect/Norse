'use client';

import { useTranslation } from 'react-i18next';

export function AlsoAtNote({ count }: { count?: number }) {
  const { t } = useTranslation('page-search');
  if (!count || count < 1) return null;
  return (
    <p
      className="text-muted-foreground text-sm font-medium"
      data-testid="also-at-count"
    >
      {t('also_at_count', {
        count,
        defaultValue: '+{{count}} locations',
      })}
    </p>
  );
}
