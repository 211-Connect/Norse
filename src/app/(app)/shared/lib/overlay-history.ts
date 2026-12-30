import { useEffect } from 'react';

const OVERLAY_ENTRY = '__overlayEntry';
const BEING_REPLACED = 'being-replaced';

const overlayEntry = () => window.history.state?.[OVERLAY_ENTRY];

export function useCloseOnBack(
  open: boolean,
  close: () => void,
  pageUrl?: string,
) {
  useEffect(() => {
    if (!open) return;
    if (!overlayEntry()) {
      window.history.pushState(
        { ...window.history.state, [OVERLAY_ENTRY]: true },
        '',
      );
    }
    window.addEventListener('popstate', close);
    return () => window.removeEventListener('popstate', close);
  }, [open, close, pageUrl]);
}

export function dropOverlayEntry() {
  if (overlayEntry() === true) window.history.back();
}

export function historyFromOverlay(history: 'push' | 'replace' = 'push') {
  if (!overlayEntry()) return history;
  window.history.replaceState(
    { ...window.history.state, [OVERLAY_ENTRY]: BEING_REPLACED },
    '',
  );
  return 'replace';
}
