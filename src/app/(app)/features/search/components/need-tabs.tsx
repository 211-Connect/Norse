'use client';

import { useTranslation } from 'react-i18next';

import { cn } from '@/app/(app)/shared/lib/utils';

export function NeedTabsFailedNotice({
  failed,
  className,
}: {
  failed: boolean;
  className?: string;
}) {
  const { t } = useTranslation('page-search');
  if (!failed) return null;
  return (
    <p
      role="status"
      data-testid="need-tabs-failed"
      className={cn('text-muted-foreground text-sm', className)}
    >
      {t('need_tabs_failed', { defaultValue: 'Some tabs could not load' })}
    </p>
  );
}
