'use client';

import dynamic from 'next/dynamic';
import { Ellipsis } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { TAP_AREA_BELOW_MD_CLASS } from '@/app/(app)/shared/lib/tap-area';
import { cn } from '@/app/(app)/shared/lib/utils';

import { ResultsPagination } from './results-pagination';

const ResultsSortV2 = dynamic(() =>
  import('./results-sort-v2').then((m) => m.ResultsSortV2),
);

export function ResultsToolbarV2({ tools }: { tools: ReactNode }) {
  const { t } = useTranslation('page-search');
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3">
      <ResultsPagination compact />
      <div className="ml-auto flex items-center gap-2">
        <ResultsSortV2 />
        <Button
          type="button"
          variant="outline"
          aria-expanded={open}
          aria-controls={panelId}
          data-testid="more-tools"
          className={cn(
            'gap-1 max-md:size-9 max-md:px-0',
            TAP_AREA_BELOW_MD_CLASS,
          )}
          onClick={() => setOpen((value) => !value)}
        >
          <Ellipsis className="size-4" aria-hidden="true" />
          <span className="max-md:sr-only">
            {t('more_tools', 'More tools')}
          </span>
        </Button>
      </div>
      <div
        id={panelId}
        hidden={!open}
        data-testid="more-tools-panel"
        className="flex basis-full flex-wrap items-center justify-end gap-2.5"
      >
        {tools}
      </div>
    </div>
  );
}
