import { pdf } from '@react-pdf/renderer';

import { createLogger } from '@/lib/logger';

import { type PdfDocumentElement } from './print-directory-dialog';

const log = createLogger('openPdfDocument');

export type OpenPdfDocumentResult =
  { ok: true } | { ok: false; reason: 'closed' | 'unknown' };

const LOAD_POLL_MS = 100;
const LOAD_TIMEOUT_MS = 30 * 1000;
/** Lets the browser's PDF viewer draw before the print dialog covers it. */
const PRINT_DELAY_MS = 1000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Whether the window shows the PDF. Polled, not a `load` listener: the browser
 * replaces the window object when the PDF takes over the waiting page, and the
 * listener is lost with it.
 */
function isShowing(printWindow: Window, url: string): boolean {
  try {
    return (
      printWindow.location.href === url &&
      printWindow.document.readyState === 'complete'
    );
  } catch {
    // The waiting page is readable, so an unreadable one is the PDF viewer.
    return true;
  }
}

async function printOnceLoaded(
  printWindow: Window,
  url: string,
  onClose: () => void,
) {
  const deadline = performance.now() + LOAD_TIMEOUT_MS;
  while (!printWindow.closed && !isShowing(printWindow, url)) {
    if (performance.now() > deadline) return;
    await wait(LOAD_POLL_MS);
  }
  if (printWindow.closed) return onClose();

  try {
    printWindow.addEventListener('beforeunload', onClose);
    await wait(PRINT_DELAY_MS);
    if (!printWindow.closed) printWindow.print();
  } catch (error) {
    // The PDF is on screen; the visitor can still print it from the viewer.
    log.warn({ err: error }, 'Could not open the print dialog');
  }
}

/**
 * Renders a react-pdf document to a Blob, shows it in `printWindow` (from
 * `openPrintWindow`, opened on the click) and triggers the native print dialog
 * once the PDF has loaded. Closes the window when the PDF can't be made;
 * `closed` means the visitor closed it first.
 */
export async function openPdfDocument(
  documentElement: PdfDocumentElement,
  printWindow: Window,
  options?: { postProcessBlob?: (blob: Blob) => Promise<Blob> },
): Promise<OpenPdfDocumentResult> {
  const startedAt = performance.now();

  try {
    let blob = await pdf(documentElement).toBlob();

    if (options?.postProcessBlob) {
      blob = await options.postProcessBlob(blob);
    }

    const renderMs = Math.round(performance.now() - startedAt);
    log.debug(
      { renderMs, blobSize: blob.size },
      'PDF blob ready, showing it in the print window',
    );

    if (printWindow.closed) {
      log.debug({ renderMs }, 'Print window closed before the PDF was ready');
      return { ok: false, reason: 'closed' };
    }

    const url = window.URL.createObjectURL(blob);
    const cleanup = () => window.URL.revokeObjectURL(url);

    setTimeout(cleanup, 10 * 60 * 1000);
    printWindow.location.replace(url);
    void printOnceLoaded(printWindow, url, cleanup);

    log.debug({ renderMs }, 'PDF shown in the print window');

    return { ok: true };
  } catch (error) {
    const renderMs = Math.round(performance.now() - startedAt);
    log.error({ err: error, renderMs }, 'Error generating PDF');
    printWindow.close();
    return { ok: false, reason: 'unknown' };
  }
}

export type DownloadPdfDocumentResult =
  { ok: true } | { ok: false; reason: 'unknown' };

/**
 * Renders a react-pdf document to a Blob and triggers a direct file download
 * via a temporary anchor element (no new tab/window). Unlike `openPdfDocument`,
 * this does not rely on `window.open`, so it isn't subject to popup blockers
 * and is safe to call without a direct user click (e.g. on page load).
 */
export async function downloadPdfDocument(
  documentElement: PdfDocumentElement,
  fileName: string,
  options?: {
    postProcessBlob?: (blob: Blob) => Promise<Blob>;
    stillWanted?: () => boolean;
  },
): Promise<DownloadPdfDocumentResult> {
  try {
    let blob = await pdf(documentElement).toBlob();

    if (options?.postProcessBlob) {
      blob = await options.postProcessBlob(blob);
    }

    if (options?.stillWanted && !options.stillWanted()) return { ok: true };

    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => window.URL.revokeObjectURL(url), 60 * 1000);

    return { ok: true };
  } catch (error) {
    console.error('Error generating PDF:', error);
    return { ok: false, reason: 'unknown' };
  }
}
