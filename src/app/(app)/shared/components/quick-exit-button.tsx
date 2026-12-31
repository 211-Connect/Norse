'use client';

import { useAtomValue } from 'jotai';

import { useAppConfig } from '../hooks/use-app-config';
import { cn } from '../lib/utils';
import { searchGuideOpenAtom } from '../store/dialogs';
import { QUICK_EXIT_CLASSNAME, SafeExitLink } from './safe-exit-link';

export function QuickExitButton() {
  const header = useAppConfig().header;
  const safeExit = header.safeExit;
  const inHeaderOnTablet = header.position === 'sticky';
  const guideOpen = useAtomValue(searchGuideOpenAtom);

  if (!safeExit?.enabled) return null;

  return (
    <SafeExitLink
      className={cn(
        'pointer-events-auto fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-4 z-[60] flex h-11 min-h-11 items-center gap-1 rounded-lg px-4 text-sm font-semibold shadow-lg max-md:shadow-none md:bottom-[max(1rem,env(safe-area-inset-bottom))] print:hidden',
        QUICK_EXIT_CLASSNAME,
        inHeaderOnTablet
          ? 'md:hidden md:[html[data-phone-map]_&]:flex md:max-lg:[html[data-search-stuck]_&]:flex md:max-lg:bottom-[max(0.5rem,env(safe-area-inset-bottom))] md:max-xl:[body[data-scroll-locked]_&]:flex md:max-xl:[html:not([data-search-stuck])_body[data-scroll-locked]_&]:top-4 md:max-xl:[html:not([data-search-stuck])_body[data-scroll-locked]_&]:right-20 md:max-xl:[html:not([data-search-stuck])_body[data-scroll-locked]_&]:bottom-auto md:max-xl:[html:not([data-search-stuck])_body[data-scroll-locked]_&]:left-auto'
          : 'xl:hidden',
        guideOpen &&
          'max-sm:top-2 max-sm:right-2 max-sm:bottom-auto max-sm:left-auto max-sm:min-w-11 max-sm:justify-center',
      )}
      testId="quick-exit-floating"
    />
  );
}
