'use client';

import { useAtomValue } from 'jotai';

import { useAppConfig } from '../hooks/use-app-config';
import { cn } from '../lib/utils';
import { emergencyPopupOpenAtom, searchGuideOpenAtom } from '../store/dialogs';
import { QUICK_EXIT_CLASSNAME, SafeExitLink } from './safe-exit-link';

export function QuickExitButton() {
  const safeExit = useAppConfig().header.safeExit;
  const popupOpen = useAtomValue(emergencyPopupOpenAtom);
  const guideOpen = useAtomValue(searchGuideOpenAtom);

  if (!safeExit?.enabled || popupOpen) return null;

  return (
    <SafeExitLink
      className={cn(
        'pointer-events-auto fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-[60] flex min-h-11 items-center gap-1 rounded-lg px-4 text-sm font-semibold shadow-lg print:hidden',
        QUICK_EXIT_CLASSNAME,
        'xl:hidden',
        guideOpen &&
          'max-sm:top-2 max-sm:right-2 max-sm:bottom-auto max-sm:left-auto max-sm:min-w-11 max-sm:justify-center',
      )}
      testId="quick-exit-floating"
    />
  );
}
