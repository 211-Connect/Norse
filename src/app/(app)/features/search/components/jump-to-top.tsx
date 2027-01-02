'use client';

import { ArrowUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

const CORNER =
  'pointer-events-none contents lg:sticky lg:-bottom-1.5 lg:z-30 lg:flex lg:h-11 lg:shrink-0 lg:items-end lg:justify-end print:hidden';
const BUTTON =
  'pointer-events-auto fixed right-4 bottom-[calc(max(1rem,env(safe-area-inset-bottom))+4.5rem)] z-30 h-11 shrink-0 gap-2 rounded-full px-6 shadow-md hover:shadow-md lg:static print:hidden';

export function JumpToTop({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation('page-search');

  return (
    <div className={CORNER}>
      <Button
        type="button"
        className={BUTTON}
        onClick={onClick}
        data-testid="jump-to-top"
        aria-label={t('jump_to_top', 'Jump to top')}
      >
        <ArrowUp className="size-5" aria-hidden="true" />
        {t('jump_to_top', 'Jump to top')}
      </Button>
    </div>
  );
}
