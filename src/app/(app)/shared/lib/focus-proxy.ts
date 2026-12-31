const PROXY_ATTRIBUTE = 'data-focus-proxy';
const PROXY_LIFETIME_MS = 4000;

export function focusProxyInput(): void {
  releaseFocusProxy();
  const proxy = document.createElement('input');
  proxy.type = 'text';
  proxy.tabIndex = -1;
  proxy.setAttribute('aria-hidden', 'true');
  proxy.setAttribute(PROXY_ATTRIBUTE, '');
  proxy.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px;';
  document.body.appendChild(proxy);
  proxy.focus({ preventScroll: true });
  window.setTimeout(releaseFocusProxy, PROXY_LIFETIME_MS);
}

export function releaseFocusProxy(): void {
  document
    .querySelectorAll(`input[${PROXY_ATTRIBUTE}]`)
    .forEach((node) => node.remove());
}
