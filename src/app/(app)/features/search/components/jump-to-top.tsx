'use client';

import { useAtomValue } from 'jotai';
import { ArrowUp } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { useBreakpoint } from '@/app/(app)/shared/hooks/use-breakpoint';
import { cn } from '@/app/(app)/shared/lib/utils';

import { viewToggleSlotAtom } from '../v2/desktop-slots';

const SIDEWAYS_STRIP =
  'contents lg:max-xl:sticky lg:max-xl:-bottom-2.5 lg:max-xl:z-30 lg:max-xl:-mx-2.5 lg:max-xl:-mb-2.5 lg:max-xl:flex lg:max-xl:shrink-0 lg:max-xl:justify-center lg:max-xl:border-t lg:max-xl:bg-white lg:max-xl:py-1.5 print:hidden';
const FLOATING =
  'fixed right-4 bottom-[calc(max(1rem,env(safe-area-inset-bottom))+4.5rem)] z-30 rounded-full px-6 shadow-md hover:shadow-md lg:sticky lg:right-auto lg:-bottom-1.5 lg:self-center lg:max-xl:static print:hidden';
const IN_VIEW_BAR = 'rounded-lg px-3 text-base font-semibold';

export function JumpToTop({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation('page-search');
  const wide = useBreakpoint(768);
  const split = useBreakpoint(1024);
  const viewBarSlot = useAtomValue(viewToggleSlotAtom);
  const slot = wide && !split ? viewBarSlot : null;

  const button = (
    <Button
      type="button"
      className={cn('h-11 shrink-0 gap-2', slot ? IN_VIEW_BAR : FLOATING)}
      onClick={onClick}
      data-testid="jump-to-top"
      aria-label={t('jump_to_top', 'Jump to top')}
    >
      <ArrowUp className="size-5" aria-hidden="true" />
      {t('jump_to_top', 'Jump to top')}
    </Button>
  );

  if (slot) return createPortal(button, slot);
  return <div className={SIDEWAYS_STRIP}>{button}</div>;
}
