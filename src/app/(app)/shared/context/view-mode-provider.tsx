'use client';

import { useAtomValue } from 'jotai';
import { useSession } from 'next-auth/react';
import { createContext, type ReactNode, useContext } from 'react';

import { useMeasuredBreakpoint } from '../hooks/use-breakpoint';
import { deviceAtom } from '../store/device';
import {
  EXPERT_VIEW_MIN_WIDTH,
  resolveViewMode,
  type ViewMode,
} from '../utils/view-mode';
import { useAppConfig } from '../hooks/use-app-config';

export const ViewModeContext = createContext<ViewMode>('simple');

export const useViewMode = () => useContext(ViewModeContext);

export function useSignedIn() {
  const { data: session } = useSession();
  return Boolean(session && !session.error);
}

export function ViewModeProvider({ children }: { children: ReactNode }) {
  const signedIn = useSignedIn();
  const { featureFlags } = useAppConfig();
  const { isDesktop } = useAtomValue(deviceAtom);
  const wide = useMeasuredBreakpoint(EXPERT_VIEW_MIN_WIDTH);
  const computer = wide ?? isDesktop;
  const mode = resolveViewMode({
    clientEnabled: Boolean(featureFlags?.enableExpertView),
    signedIn,
    computer,
  });
  return (
    <ViewModeContext.Provider value={mode}>{children}</ViewModeContext.Provider>
  );
}
