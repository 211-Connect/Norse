'use client';

import { FileDown, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

import { useGuides } from './guides-provider';

/**
 * A guide page's buttons: Download makes and downloads the PDF for the
 * page's area at once; Customize opens the dialog on that area to choose
 * sections or a language first.
 */
export function GuidePageActions({
  guideId,
  areaId,
}: {
  guideId: number;
  areaId: string;
}) {
  const { t } = useTranslation('guides');
  const { openGuide } = useGuides();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        onClick={() => openGuide(guideId, areaId, { start: true })}
        data-testid="guide-page-download"
      >
        <FileDown className="me-2 size-4" aria-hidden="true" />
        {t('dialog.download')}
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => openGuide(guideId, areaId)}
      >
        <SlidersHorizontal className="me-2 size-4" aria-hidden="true" />
        {t('page.customize')}
      </Button>
    </div>
  );
}
