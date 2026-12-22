/**
 * Opens the tab a PDF will be shown in, with `message` until it is ready.
 *
 * Call it straight from the click, before any `await`: browsers allow a popup
 * only for a few seconds after a click, and a long list takes longer than that
 * to load and render. Returns null when the browser blocked it.
 *
 * Kept apart from `openPdfDocument`, so callers that load the PDF renderer on
 * demand can open the tab first.
 */
export function openPrintWindow(message: string): Window | null {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return null;

  const { document: doc } = printWindow;
  doc.title = message;
  doc.documentElement.lang = document.documentElement.lang;
  doc.documentElement.dir = document.documentElement.dir;
  const text = doc.createElement('p');
  text.setAttribute('role', 'status');
  text.style.cssText = 'margin:3rem;text-align:center;font:1rem sans-serif';
  text.textContent = message;
  doc.body.append(text);

  return printWindow;
}
