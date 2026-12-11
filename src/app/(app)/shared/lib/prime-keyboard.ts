const PROBE_LIFETIME_MS = 2000;

export function primeKeyboard(): void {
  if (typeof document === 'undefined') return;
  const probe = document.createElement('input');
  probe.setAttribute('aria-hidden', 'true');
  probe.setAttribute('data-testid', 'keyboard-probe');
  probe.tabIndex = -1;
  probe.readOnly = false;
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;border:0;padding:0;font-size:16px;pointer-events:none';
  document.body.appendChild(probe);
  probe.focus({ preventScroll: true });

  const release = () => {
    clearTimeout(timer);
    document.removeEventListener('focusin', onFocusIn);
    probe.remove();
  };
  const onFocusIn = (event: FocusEvent) => {
    if (event.target !== probe) release();
  };
  const timer = setTimeout(release, PROBE_LIFETIME_MS);
  document.addEventListener('focusin', onFocusIn);
}
