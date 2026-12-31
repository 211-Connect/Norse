export function focusFirstVisible(selector: string): boolean {
  const controls = Array.from(document.querySelectorAll<HTMLElement>(selector));
  const target = controls.find((el) => el.getClientRects().length > 0);
  if (!target) return false;
  target.focus({ preventScroll: true });
  return true;
}
