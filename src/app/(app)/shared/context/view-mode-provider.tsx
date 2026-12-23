'use client';

import { useSession } from 'next-auth/react';
import { createContext, type ReactNode, useContext } from 'react';

import { useBreakpoint } from '../hooks/use-breakpoint';
import {
  EXPERT_VIEW_MIN_WIDTH,
  resolveViewMode,
  type ViewMode,
} from '../utils/view-mode';
import { useAppConfig } from '../hooks/use-app-config';

export const ViewModeContext = createContext<ViewMode>('simple');

export const useViewMode = () => useContext(ViewModeContext);

export function ViewModeProvider({ children }: { children: ReactNode }) {
  const { data: session } = useSession();
  const { featureFlags } = useAppConfig();
  const computer = useBreakpoint(EXPERT_VIEW_MIN_WIDTH);
  const mode = resolveViewMode({
    clientEnabled: Boolean(featureFlags?.enableExpertView),
    signedIn: Boolean(session && !session.error),
    computer,
  });
  return (
    <ViewModeContext.Provider value={mode}>{children}</ViewModeContext.Provider>
  );
}
