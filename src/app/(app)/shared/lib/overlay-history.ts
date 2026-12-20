import { useEffect } from 'react';

const OVERLAY_ENTRY = '__overlayEntry';

const isOnOverlayEntry = () => Boolean(window.history.state?.[OVERLAY_ENTRY]);

export function useCloseOnBack(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    if (!isOnOverlayEntry()) {
      window.history.pushState(
        { ...window.history.state, [OVERLAY_ENTRY]: true },
        '',
      );
    }
    window.addEventListener('popstate', close);
    return () => window.removeEventListener('popstate', close);
  }, [open, close]);
}

export function dropOverlayEntry() {
  if (isOnOverlayEntry()) window.history.back();
}

export const historyFromOverlay = (history: 'push' | 'replace' = 'push') =>
  isOnOverlayEntry() ? 'replace' : history;
