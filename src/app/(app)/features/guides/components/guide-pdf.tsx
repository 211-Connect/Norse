'use client';

import type { PrintVariant } from '@/app/(app)/shared/components/directory-print/print-options';
import { I18nextProvider } from 'react-i18next';

import {
  guideFileName,
  type GuidePdfTranslate,
  guideToPdfData,
} from '@/app/(app)/features/guides/lib/guide-pdf-data';
import {
  downloadPdfDocument,
  openPdfDocument,
} from '@/app/(app)/shared/components/directory-print/openPdfDocument';
import { PdfFontProvider } from '@/app/(app)/shared/components/directory-print/pdf-fonts';
import { PDFPrintableDirectory } from '@/app/(app)/shared/components/directory-print/pdf-printable-directory';
import type { PdfDocumentElement } from '@/app/(app)/shared/components/directory-print/print-directory-dialog';
import { createPrintI18nInstance } from '@/app/(app)/shared/components/directory-print/print-i18n';
import { withCustomBasePathAppendedToDomain } from '@/app/(app)/shared/lib/utils';
import type { MadeGuide } from '@/app/(app)/shared/serverActions/guides/makeGuide';

/** Download the PDF, or show it in a window from `openPrintWindow` to print. */
export type GuidePdfOutput = 'download' | { printWindow: Window };

/**
 * Renders a made guide as a PDF in the browser and downloads it or opens it
 * to print; false when that failed. Loaded on demand by the guide dialog, so
 * `@react-pdf/renderer` stays out of the pages' first load. The PDF's own words
 * follow the guide's language, not the page's.
 */
export async function outputGuidePdf(
  made: MadeGuide,
  output: GuidePdfOutput,
  options: {
    language: string;
    defaultLocale: string;
    logoUrl?: string;
    /** The print template; default the phone book (`line-listing`). */
    layout?: PrintVariant;
    stillWanted?: () => boolean;
  },
): Promise<boolean> {
  const { language, defaultLocale, logoUrl, layout = 'line-listing' } = options;
  const printI18n = await createPrintI18nInstance(language, defaultLocale, [
    'page-list',
    'guides',
  ]);
  const element: PdfDocumentElement = (
    <PdfFontProvider locale={language}>
      <I18nextProvider i18n={printI18n}>
        <PDFPrintableDirectory
          data={guideToPdfData(
            made,
            printI18n.getFixedT(language, 'guides') as GuidePdfTranslate,
          )}
          variant={layout}
          columnFlow="rows"
          fontSizeMode="default"
          currentDomain={withCustomBasePathAppendedToDomain(
            window.location.hostname,
          )}
          currentDate={new Date().toLocaleDateString(language, {
            month: '2-digit',
            day: '2-digit',
            year: 'numeric',
          })}
          brandLogoUrl={logoUrl}
        />
      </I18nextProvider>
    </PdfFontProvider>
  );
  if (output !== 'download') {
    const result = await openPdfDocument(element, output.printWindow);
    return result.ok || result.reason === 'closed';
  }
  const result = await downloadPdfDocument(element, guideFileName(made), {
    stillWanted: options.stillWanted,
  });
  return result.ok;
}
