import type {
  PrintableDirectoryPreviewSectionResourceDto,
  ResourceTranslationOpenApiDto,
  TransformedResourceOpenApiDto,
} from '@/lib/api/generated/data-contracts';
import type { Resource } from '@/types/resource';

const FAVORITE_FIELDS = [
  '_id',
  'serviceAtLocationId',
  'displayName',
  'displayPhoneNumber',
  'email',
  'website',
  'location',
  'locationName',
  'addresses',
  'attribution',
  'organizationAlternateName',
] as const satisfies (keyof TransformedResourceOpenApiDto)[];

const TRANSLATION_FIELDS = [
  'locale',
  'displayName',
  'serviceName',
  'serviceSummary',
  'serviceDescription',
  'alert',
  'alertStartDate',
  'hours',
  'fees',
  'languages',
  'eligibilities',
  'accessibility',
  'transportation',
  'applicationProcess',
  'requiredDocuments',
  'taxonomies',
  'attributeValues',
] as const satisfies (keyof ResourceTranslationOpenApiDto)[];

/**
 * A favorite as sent to the browser: only what a favorites card, map dot or PDF
 * shows. The whole record holds much more, above all the service area, an
 * outline of up to 70 KB for a statewide service: 43 favorites made a page of
 * 1.7 MB, and such lists failed with a 502 on mn.gov (ISS-3181).
 */
export type ListFavorite = Pick<
  TransformedResourceOpenApiDto,
  (typeof FAVORITE_FIELDS)[number]
> & {
  translation?: Pick<
    ResourceTranslationOpenApiDto,
    (typeof TRANSLATION_FIELDS)[number]
  >;
};

function pick<T extends object, K extends keyof T>(
  source: T,
  keys: readonly K[],
): Pick<T, K> {
  return Object.fromEntries(
    keys.filter((key) => key in source).map((key) => [key, source[key]]),
  ) as Pick<T, K>;
}

/** What a directory or guide PDF, or a guide page, reads (`previewResourceToItemData`). */
const PRINT_FIELDS = [
  '_id',
  'displayName',
  'displayPhoneNumber',
  'email',
  'website',
  'addresses',
  'languages',
] as const satisfies (keyof TransformedResourceOpenApiDto)[];

const PRINT_TRANSLATION_FIELDS = [
  'displayName',
  'serviceName',
  'serviceDescription',
  'hours',
  'fees',
  'languages',
  'eligibilities',
  'accessibility',
  'transportation',
  'requiredDocuments',
] as const satisfies (keyof ResourceTranslationOpenApiDto)[];

/** A resource of a printable directory or guide, as sent to the browser and kept in Redis. */
export type PrintResource = {
  id: string;
  resource: Pick<
    TransformedResourceOpenApiDto,
    (typeof PRINT_FIELDS)[number]
  > & {
    translation?: Pick<
      ResourceTranslationOpenApiDto,
      (typeof PRINT_TRANSLATION_FIELDS)[number]
    >;
  };
};

type PreviewSection = {
  resources: PrintableDirectoryPreviewSectionResourceDto[];
};

/** A directory or guide preview with its resources cut down to `PrintResource`. */
export type PrintPreview<T extends { sections: PreviewSection[] }> = Omit<
  T,
  'sections'
> & {
  sections: (Omit<T['sections'][number], 'resources'> & {
    resources: PrintResource[];
  })[];
};

const RESOURCE_FIELDS = [
  'id',
  'name',
  'serviceName',
  'description',
  'alert',
  'alertStartDate',
  'phone',
  'email',
  'website',
  'address',
  'addresses',
  'location',
  'locationName',
  'attribution',
  'organizationAlternateName',
  'hours',
  'fees',
  'languages',
  'eligibilities',
  'accessibility',
  'transportation',
  'applicationProcess',
  'requiredDocuments',
  'categories',
  'facets',
  'attributeValues',
  'translations',
] as const satisfies (keyof Resource)[];

/** The same for a signed-out visitor's local favorite. */
export type ListResource = Pick<Resource, (typeof RESOURCE_FIELDS)[number]>;

export function toListFavorite(
  favorite: TransformedResourceOpenApiDto,
): ListFavorite {
  const { translation } = favorite;
  return {
    ...pick(favorite, FAVORITE_FIELDS),
    ...(translation && { translation: pick(translation, TRANSLATION_FIELDS) }),
  };
}

export function toListResource(resource: Resource): ListResource {
  return pick(resource, RESOURCE_FIELDS);
}

function toPrintResource({
  id,
  resource,
}: PrintableDirectoryPreviewSectionResourceDto): PrintResource {
  const { translation } = resource;
  return {
    id,
    resource: {
      ...pick(resource, PRINT_FIELDS),
      ...(translation && {
        translation: pick(translation, PRINT_TRANSLATION_FIELDS),
      }),
    },
  };
}

export function toPrintPreview<T extends { sections: PreviewSection[] }>(
  preview: T,
): PrintPreview<T> {
  const sections = preview.sections.map((section) => ({
    ...section,
    resources: section.resources.map(toPrintResource),
  }));
  return { ...preview, sections } as PrintPreview<T>;
}
