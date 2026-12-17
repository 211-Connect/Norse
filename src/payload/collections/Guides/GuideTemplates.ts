import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  CollectionBeforeValidateHook,
  CollectionConfig,
  Field,
  PayloadRequest,
  TextFieldSingleValidation,
} from 'payload';

import {
  autoGuideSlug,
  guideSlugProblem,
} from '@/app/(app)/features/guides/lib/guide-pages';

import { createLogger } from '@/lib/logger';
import { defaultLocale } from '@/payload/i18n/locales';
import { clearGuidesCache } from '@/payload/services/guidesCache';
import { queueReadyMadeCheck } from '@/payload/services/guidesReadyMade';
import {
  type GuideTemplateTexts,
  changedGuideTexts,
} from '@/payload/jobs/translateGuideTemplate';
import { validateRegions } from '@/payload/utilities/validateRegions';

import { superAdminOrSupportOrTenantAccess } from '../Users/access/roles';

const log = createLogger('guide-templates');

const COMPONENTS = '@/payload/collections/Guides/components';

function tenantIdOf(doc: { tenant?: unknown }): string | null {
  const tenant = doc?.tenant;
  if (typeof tenant === 'string') return tenant;
  if (tenant && typeof tenant === 'object' && 'id' in tenant) {
    return String((tenant as { id: unknown }).id);
  }
  return null;
}

/** Another of the tenant's guides with `slug` in the request's locale. */
async function guideWithSlug(
  req: PayloadRequest,
  tenant: string,
  slug: string,
  id: number | string | undefined,
): Promise<{ name: string } | null> {
  const { docs } = await req.payload.find({
    collection: 'guide-templates',
    where: {
      and: [
        { tenant: { equals: tenant } },
        { slug: { equals: slug } },
        ...(id ? [{ id: { not_equals: id } }] : []),
      ],
    },
    locale: (req.locale ?? defaultLocale) as never,
    limit: 1,
    depth: 0,
    pagination: false,
    select: { name: true },
    req,
  });
  return docs[0] ?? null;
}

/** Well formed and not another guide's slug in this locale. */
const validateGuideSlug: TextFieldSingleValidation = async (
  value,
  { data, id, req },
) => {
  if (!value) return true; // filled from the name
  const problem = guideSlugProblem(value);
  if (problem) return problem;
  const tenant = tenantIdOf(data as { tenant?: unknown });
  if (!tenant) return true;
  const other = await guideWithSlug(req, tenant, value, id);
  return other
    ? `Another guide (${other.name}) already uses "${value}" in this language.`
    : true;
};

/**
 * A slug from the name when this locale has none (a new guide, or a
 * translation saved for the first time), made unique among the tenant's
 * guides with `-2`, `-3`… Left empty for a name without Latin letters: its
 * pages then use the default locale's slug.
 */
const fillSlug: CollectionBeforeValidateHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (!data || data.slug || originalDoc?.slug) return data;
  const name = (data.name ?? originalDoc?.name) as string | undefined;
  const base = name ? autoGuideSlug(name) : '';
  const tenant = tenantIdOf(data.tenant ? data : (originalDoc ?? {}));
  if (!base || !tenant) return data;
  let slug = base;
  for (
    let n = 2;
    await guideWithSlug(req, tenant, slug, originalDoc?.id);
    n++
  ) {
    slug = `${base.slice(0, 76)}-${n}`;
  }
  data.slug = slug;
  return data;
};

/**
 * A changed slug keeps redirecting: the slug it replaces joins `oldSlugs`
 * (every locale's together), read by the public app (docs/guides.md,
 * "Guide pages").
 */
const keepOldSlug: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  const before = originalDoc?.slug as string | null | undefined;
  if (!before || data.slug === undefined || data.slug === before) return data;
  const old = (originalDoc?.oldSlugs as string[] | null | undefined) ?? [];
  data.oldSlugs = [...new Set([...old, before])].filter(
    (slug) => slug !== data.slug,
  );
  return data;
};

/**
 * What the ready-made check depends on: status, ready-made areas and the
 * searches. Texts (and so translations) are left out.
 */
function readyMadeInputs(doc: Record<string, unknown> | undefined): string {
  if (!doc) return '';
  const sections =
    (doc.sections as Record<string, unknown>[] | undefined) ?? [];
  return JSON.stringify([
    doc.status,
    doc.readyMadeAreas,
    doc.removeDuplicates,
    doc.defaultMaxPerSection,
    sections.map((section) => [
      section.id,
      section.maxResources,
      section.sources,
    ]),
  ]);
}

/**
 * The public app's cached guide list and searches go stale on any change;
 * the ready-made guides only when their inputs changed.
 */
const clearCacheAfterChange: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
}) => {
  const tenantId = tenantIdOf(doc);
  if (!tenantId) return doc;
  await clearGuidesCache(tenantId);
  if (readyMadeInputs(doc) !== readyMadeInputs(previousDoc)) {
    await queueReadyMadeCheck(tenantId);
  }
  return doc;
};

const clearCacheAfterDelete: CollectionAfterDeleteHook = async ({ doc }) => {
  const tenantId = tenantIdOf(doc);
  if (!tenantId) return doc;
  await clearGuidesCache(tenantId);
  await queueReadyMadeCheck(tenantId);
  return doc;
};

/**
 * Translates the name, description and section texts into the tenant's
 * other locales whenever they change in the default locale. Never blocks
 * the save.
 */
const queueTranslation: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
  context,
}) => {
  if (context?.skipGuideTemplateTranslation) return doc;
  if ((req.locale ?? defaultLocale) !== defaultLocale) return doc;
  const paths = changedGuideTexts(
    operation === 'create' ? null : (previousDoc as GuideTemplateTexts),
    doc as GuideTemplateTexts,
  );
  if (paths.length === 0) return doc;
  try {
    await req.payload.jobs.queue({
      task: 'translateGuideTemplate',
      input: { templateId: doc.id, paths },
      queue: 'translation',
      req,
    });
  } catch (error) {
    log.error(
      { err: error, templateId: doc.id },
      'Failed to queue guide template translation; save continues',
    );
  }
  return doc;
};

/** One search a section lists resources from, copied from its source. */
const sourceFields: Field[] = [
  {
    name: 'status',
    type: 'ui',
    admin: {
      components: { Field: `${COMPONENTS}/GuideSourceStatus` },
    },
  },
  {
    type: 'row',
    fields: [
      {
        name: 'label',
        type: 'text',
        required: true,
        admin: {
          width: '30%',
          description: 'For editors only; not printed.',
        },
      },
      {
        name: 'queryType',
        label: 'Search by',
        type: 'select',
        required: true,
        defaultValue: 'taxonomy',
        options: [
          { label: 'Taxonomy codes', value: 'taxonomy' },
          { label: 'Text', value: 'text' },
        ],
        admin: { width: '20%' },
      },
      {
        name: 'query',
        type: 'text',
        required: true,
        admin: {
          width: '50%',
          description:
            'Comma-separated taxonomy codes, or the text to search for.',
        },
      },
    ],
  },
  {
    type: 'row',
    fields: [
      {
        name: 'kind',
        label: 'Copied from',
        type: 'select',
        required: true,
        defaultValue: 'custom',
        options: [
          { label: 'Topic card subtopic', value: 'subtopic' },
          { label: 'Search suggestion', value: 'suggestion' },
          { label: 'Custom query', value: 'custom' },
        ],
        // Set by the "Add sources" picker; the status above the row says
        // when the search differs from its source.
        admin: { width: '30%', readOnly: true },
      },
      {
        name: 'ref',
        type: 'text',
        // Id of the subtopic or suggestion in the Resource Directory, set
        // by the picker and read by GuideSourceStatus.
        admin: { hidden: true },
      },
    ],
  },
];

/**
 * A printable guide template (docs/guides.md): sections of searches that a
 * visitor prints for an area they choose, or downloads ready-made for the
 * areas picked here. Each source keeps a copy of its search, like a landing
 * page topic, so the guide keeps working when the subtopic changes.
 */
export const GuideTemplates: CollectionConfig = {
  slug: 'guide-templates',
  dbName: 'guide_templates',
  labels: { singular: 'Guide template', plural: 'Guide templates' },
  // Drag to reorder in the list: the order on the Guides page and home page.
  orderable: true,
  access: {
    read: superAdminOrSupportOrTenantAccess,
    create: superAdminOrSupportOrTenantAccess,
    update: superAdminOrSupportOrTenantAccess,
    delete: superAdminOrSupportOrTenantAccess,
  },
  versions: { drafts: false, maxPerDoc: 50 },
  hooks: {
    beforeValidate: [fillSlug],
    beforeChange: [keepOldSlug],
    afterChange: [queueTranslation, clearCacheAfterChange],
    afterDelete: [clearCacheAfterDelete],
  },
  admin: {
    useAsTitle: 'name',
    group: 'Guides',
    defaultColumns: ['name', 'status', 'showOnHome', 'updatedAt'],
    description:
      'Printable guides visitors download for their area. Drag rows to set the order on the Guides page. Turn guides on in Resource Directory → Feature Flags.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'name',
          type: 'text',
          required: true,
          localized: true,
          admin: {
            width: '60%',
            description:
              'Built around a situation or audience, e.g. "Keeping your home". Written in English and translated automatically.',
          },
        },
        {
          name: 'status',
          type: 'select',
          required: true,
          defaultValue: 'draft',
          index: true,
          options: [
            { label: 'Draft', value: 'draft' },
            { label: 'Published', value: 'published' },
          ],
          admin: {
            width: '20%',
            description: 'Only published guides are shown.',
          },
        },
        {
          name: 'showOnHome',
          label: 'Show on home page',
          type: 'checkbox',
          defaultValue: false,
          admin: {
            width: '20%',
            description:
              'When none is ticked, the home page shows the first guides in order.',
          },
        },
      ],
    },
    {
      name: 'slug',
      type: 'text',
      localized: true,
      index: true,
      validate: validateGuideSlug,
      admin: {
        description:
          'The guide part of its web pages, e.g. food-help in /guides/food-help/tacoma-wa. Filled from the name; a changed one keeps redirecting.',
      },
    },
    {
      // Slugs the guide had before, in any language: they redirect.
      name: 'oldSlugs',
      type: 'json',
      admin: { hidden: true },
    },
    {
      name: 'description',
      type: 'textarea',
      localized: true,
      admin: {
        description:
          'One line on the guide card, e.g. "For renters behind on rent or bills."',
      },
    },
    {
      name: 'image',
      type: 'upload',
      relationTo: 'tenant-media',
      admin: {
        description: 'Optional picture or icon for the Guides page card.',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'removeDuplicates',
          label: 'Remove duplicates across sections',
          type: 'checkbox',
          defaultValue: true,
          admin: {
            width: '50%',
            description:
              'A resource is listed only in the first section that has it.',
          },
        },
        {
          name: 'defaultMaxPerSection',
          label: 'Default max per section',
          type: 'number',
          required: true,
          min: 1,
          max: 100,
          defaultValue: 25,
          admin: {
            step: 1,
            width: '50%',
            description: 'A section can set its own.',
          },
        },
      ],
    },
    {
      name: 'sections',
      type: 'array',
      required: true,
      minRows: 1,
      labels: { singular: 'Section', plural: 'Sections' },
      admin: {
        initCollapsed: false,
        components: {
          RowLabel: `${COMPONENTS}/GuideRowLabels#GuideSectionRowLabel`,
        },
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'heading',
              type: 'text',
              required: true,
              localized: true,
              admin: { width: '70%', placeholder: 'Rent help' },
            },
            {
              name: 'maxResources',
              label: 'Max resources',
              type: 'number',
              min: 1,
              max: 100,
              admin: {
                step: 1,
                width: '30%',
                description: 'Empty: the default max.',
              },
            },
          ],
        },
        {
          name: 'description',
          type: 'textarea',
          localized: true,
          admin: { description: 'Optional, printed under the heading.' },
        },
        {
          name: 'sources',
          type: 'array',
          required: true,
          minRows: 1,
          dbName: 'guide_templates_sources',
          labels: { singular: 'Source', plural: 'Sources' },
          admin: {
            initCollapsed: true,
            // Rows come from the "Add sources" picker below (topics,
            // suggestions or a custom query); Payload's own empty-row button
            // is hidden in GuideSourcePicker.css.
            className: 'guide-sources',
            components: {
              RowLabel: `${COMPONENTS}/GuideRowLabels#GuideSourceRowLabel`,
            },
          },
          fields: sourceFields,
        },
        {
          name: 'addSources',
          type: 'ui',
          admin: {
            components: { Field: `${COMPONENTS}/GuideSourcePicker` },
          },
        },
      ],
    },
    {
      name: 'readyMadeAreas',
      type: 'json',
      validate: validateRegions,
      admin: {
        components: {
          Field: {
            path: '@/payload/collections/LandingPages/components/RegionPickerField',
            clientProps: {
              title: 'Ready-made areas',
              description:
                'Counties and cities where this guide is listed ready to download, as one click. Pick them from the areas visitors can choose (Resource Directory → Guides). Areas where the guide finds nothing are not listed.',
              stateNote: 'tick counties and cities',
              removeConfirm:
                'Remove {state} and all its ready-made counties and cities?',
            },
          },
        },
      },
    },
  ],
};
