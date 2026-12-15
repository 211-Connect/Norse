import type { MadeGuide } from '@/app/(app)/shared/serverActions/guides/makeGuide';
import {
  type PrintableDirectoryPdfData,
  previewResourceToItemData,
} from '@/app/(app)/shared/utils/printable-directory-transformers';

/**
 * A made guide as the printable directory PDF renders it: the guide name
 * and area on the cover and in the header, the site and date in the footer,
 * sections with no resources left out.
 */
export function guideToPdfData(guide: MadeGuide): PrintableDirectoryPdfData {
  return {
    name: guide.name,
    cover: {
      title: guide.name,
      description: guide.area.name,
    },
    header: {
      layout: ['logo', 'text'],
      text: `${guide.name} · ${guide.area.name}`,
    },
    footer: { layout: ['domain', 'date'], text: '' },
    sections: guide.sections
      .filter((section) => section.resources.length > 0)
      .map((section) => ({
        id: section.id,
        heading: section.heading,
        description: section.description,
        items: section.resources.map(previewResourceToItemData),
      })),
  };
}

/** `Food Help` in `Pierce County, WA` → `food-help-pierce-county-wa.pdf`. */
export function guideFileName(guide: MadeGuide): string {
  const slug = `${guide.name} ${guide.area.name}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'guide'}.pdf`;
}
