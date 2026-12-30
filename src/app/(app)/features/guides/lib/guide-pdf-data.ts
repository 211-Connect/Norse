import type { MadeGuide } from '@/app/(app)/shared/serverActions/guides/makeGuide';
import {
  type PrintableDirectoryPdfData,
  previewResourceToItemData,
} from '@/app/(app)/shared/utils/printable-directory-transformers';
import { foldText } from '@/app/(app)/shared/lib/fold-text';

/** The PDF's own words, in the guide's language (`guides` namespace). */
export type GuidePdfTranslate = (
  key: 'pdf.contents' | 'pdf.places' | 'pdf.note',
  options?: { count: number },
) => string;

/**
 * A made guide as the printable directory PDF renders it: a cover with the
 * logo, the guide name and area, its description, the sections with how
 * many places each lists and a reminder to call first; the guide and area
 * in the header, the site and date in the footer; sections with no
 * resources left out.
 */
export function guideToPdfData(
  guide: MadeGuide,
  t: GuidePdfTranslate,
): PrintableDirectoryPdfData {
  const sections = guide.sections.filter(
    (section) => section.resources.length > 0,
  );
  return {
    name: guide.name,
    cover: {
      title: guide.name,
      description: guide.area.name,
      showLogo: true,
      intro: guide.description || undefined,
      contents: {
        label: t('pdf.contents'),
        items: sections.map((section) => ({
          heading: section.heading,
          detail: t('pdf.places', { count: section.resources.length }),
        })),
      },
      note: t('pdf.note'),
    },
    header: {
      layout: ['logo', 'text', 'endText'],
      text: guide.name,
      endText: guide.area.name,
    },
    footer: { layout: ['domain', 'date'], text: '' },
    sections: sections.map((section) => ({
      id: section.id,
      heading: section.heading,
      description: section.description,
      items: section.resources.map(previewResourceToItemData),
    })),
  };
}

/** `Food Help` in `Pierce County, WA` → `food-help-pierce-county-wa.pdf`. */
export function guideFileName(guide: MadeGuide): string {
  const slug = foldText(`${guide.name} ${guide.area.name}`)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'guide'}.pdf`;
}
