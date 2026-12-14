import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type CollectionConfig,
  type TextFieldSingleValidation,
} from 'payload';

import { topicSlugProblem } from '@/app/(app)/features/landing-pages/lib/slugs';
import { createLogger } from '@/lib/logger';
import { defaultLocale } from '@/payload/i18n/locales';
import {
  LANDING_TOPIC_TRANSLATED_FIELDS,
  type LandingTopicField,
  autoTopicSlug,
} from '@/payload/jobs/translateLandingTopic';

import { superAdminOrSupportOrTenantAccess } from '../Users/access/roles';
import { landingCopyFields } from './copyFields';

const log = createLogger('landing-page-topics');

const tenantIdOf = (tenant: unknown): string | undefined =>
  typeof tenant === 'object' && tenant
    ? (tenant as { id: string }).id
    : (tenant as string | undefined);

/** Well formed, not reserved, and not another topic's slug in this locale. */
const validateTopicSlug: TextFieldSingleValidation = async (
  value,
  { data, id, req },
) => {
  if (!value) return true; // filled from the name, or the default locale's
  const problem = topicSlugProblem(value);
  if (problem) return problem;
  const tenant = tenantIdOf((data as { tenant?: unknown })?.tenant);
  if (!tenant) return true;
  const { docs } = await req.payload.find({
    collection: 'landing-page-topics',
    where: {
      and: [
        { tenant: { equals: tenant } },
        { slug: { equals: value } },
        ...(id ? [{ id: { not_equals: id } }] : []),
      ],
    },
    locale: req.locale ?? defaultLocale,
    limit: 1,
    depth: 0,
    req,
    // A trashed topic keeps its URLs, which still redirect.
    trash: true,
  });
  if (!docs.length) return true;
  return docs[0].deletedAt
    ? `A topic in the trash (${docs[0].name}) still uses "${value}" in this language.`
    : `Another topic (${docs[0].name}) already uses "${value}" in this language.`;
};

/** The default-locale slug, from the name, when none was typed. */
const fillSlug: CollectionBeforeChangeHook = ({ data, req }) => {
  if ((req.locale ?? defaultLocale) !== defaultLocale) return data;
  if (!data.slug && data.name) data.slug = autoTopicSlug(data.name);
  return data;
};

const valueAt = (doc: unknown, field: string) =>
  field
    .split('.')
    .reduce<unknown>(
      (node, key) => (node as Record<string, unknown> | undefined)?.[key],
      doc,
    );

/**
 * Translates the name and copy into the tenant's other locales whenever
 * they change in the default locale. Never blocks the save.
 */
const queueTranslation: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
  context,
}) => {
  if (context?.skipLandingTopicTranslation) return doc;
  if ((req.locale ?? defaultLocale) !== defaultLocale) return doc;
  const fields = LANDING_TOPIC_TRANSLATED_FIELDS.filter((field) => {
    const value = valueAt(doc, field) || null;
    // A copy field emptied in the default locale is emptied everywhere (the
    // job clears it); the name is never emptied.
    if (!value && (field === 'name' || operation === 'create')) return false;
    return (
      operation === 'create' || value !== (valueAt(previousDoc, field) || null)
    );
  }) as LandingTopicField[];
  if (fields.length === 0) return doc;
  try {
    await req.payload.jobs.queue({
      task: 'translateLandingTopic',
      input: { topicId: doc.id, fields },
      queue: 'translation',
      req,
    });
  } catch (error) {
    log.error(
      { err: error, topicId: doc.id },
      'Failed to queue landing topic translation; save continues',
    );
  }
  return doc;
};

/**
 * A slug saved on a topic with pages moves them to it without Apply changes:
 * the generation job, with `topicId`, after this save commits (the old
 * URLs redirect). The translation job applies the slugs it sets itself.
 */
const queueAddressUpdate: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
  context,
}) => {
  if (operation !== 'update' || context?.skipLandingTopicTranslation) {
    return doc;
  }
  if ((doc.slug ?? null) === (previousDoc?.slug ?? null)) return doc;
  const tenantId = tenantIdOf(doc.tenant);
  if (!tenantId) return doc;
  try {
    await req.payload.jobs.queue({
      task: 'generateLandingPages',
      input: { tenantId, topicId: doc.id },
      queue: 'landingPages',
      req,
    });
  } catch (error) {
    log.error(
      { err: error, topicId: doc.id },
      'Failed to queue landing topic address update; save continues',
    );
  }
  return doc;
};

/**
 * Pages keep their topic for good (a retired page redirects to the topic's
 * search), so a topic with pages stays in the trash rather than being
 * deleted for good. Moving it to the trash is an update, not a delete.
 */
const refuseDeleteWithPages: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const { totalDocs } = await req.payload.count({
    collection: 'landing-pages',
    where: { topic: { equals: id } },
    req,
  });
  if (totalDocs > 0) {
    throw new APIError(
      `This topic has ${totalDocs} landing pages, which redirect using its search, so it stays in the trash.`,
      400,
      undefined,
      true,
    );
  }
};

/**
 * A landing-page topic: its name and slug per locale, and a copy of the
 * search it runs, taken from a topic-card subtopic, a search suggestion or
 * written by hand. The copy keeps pages working when the source changes;
 * `source` lets the editor warn about it (docs/landing-pages.md).
 */
export const LandingPageTopics: CollectionConfig = {
  slug: 'landing-page-topics',
  dbName: 'lp_topics',
  // `getLandingPagesVersion`: the tenant's latest `updatedAt` and
  // `translatedAt` without a scan.
  indexes: [
    { fields: ['tenant', 'updatedAt'] },
    { fields: ['tenant', 'translatedAt'] },
  ],
  labels: { singular: 'Landing page topic', plural: 'Landing page topics' },
  access: {
    read: superAdminOrSupportOrTenantAccess,
    create: superAdminOrSupportOrTenantAccess,
    update: superAdminOrSupportOrTenantAccess,
    delete: superAdminOrSupportOrTenantAccess,
  },
  versions: { drafts: false, maxPerDoc: 50 },
  // Deleting moves a topic to the trash: Apply changes then retires its
  // pages, and restoring it brings them back.
  trash: true,
  hooks: {
    beforeChange: [fillSlug],
    afterChange: [queueTranslation, queueAddressUpdate],
    beforeDelete: [refuseDeleteWithPages],
  },
  admin: {
    pagination: { defaultLimit: 100, limits: [25, 50, 100, 200] },
    useAsTitle: 'name',
    group: 'Landing pages',
    defaultColumns: ['name', 'slug', 'search.queryType', 'updatedAt'],
  },
  fields: [
    {
      // When `translateLandingTopic` last wrote the topic. The job keeps the
      // editor's `updatedAt` (so an open edit view doesn't go stale), and
      // `getLandingPagesVersion` reads this instead to refresh caches.
      name: 'translatedAt',
      type: 'date',
      admin: { hidden: true },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'name',
          type: 'text',
          required: true,
          localized: true,
          admin: {
            description:
              'What the topic is called on its pages, in the words people search with.',
          },
        },
        {
          name: 'slug',
          type: 'text',
          localized: true,
          index: true,
          validate: validateTopicSlug,
          admin: {
            description:
              'The first part of the page URL, e.g. food-pantries in /food-pantries/tacoma-wa.',
          },
        },
      ],
    },
    {
      name: 'slugWarning',
      type: 'ui',
      admin: {
        components: {
          Field:
            '@/payload/collections/LandingPages/components/LandingTopicSlugWarning',
        },
      },
    },
    {
      name: 'sourceStatus',
      type: 'ui',
      admin: {
        components: {
          Field:
            '@/payload/collections/LandingPages/components/LandingTopicSourceField',
        },
      },
    },
    {
      name: 'search',
      type: 'group',
      admin: {
        description:
          'The search behind every page of this topic, copied from its source.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'queryType',
              type: 'select',
              required: true,
              defaultValue: 'taxonomy',
              options: [
                { label: 'Taxonomy codes', value: 'taxonomy' },
                { label: 'Text', value: 'text' },
              ],
            },
            {
              name: 'query',
              type: 'text',
              required: true,
              admin: {
                description:
                  'Comma-separated taxonomy codes, or the text to search for.',
              },
            },
          ],
        },
      ],
    },
    {
      name: 'source',
      type: 'group',
      admin: {
        description: 'Where the search was copied from.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'kind',
              type: 'select',
              required: true,
              defaultValue: 'custom',
              options: [
                { label: 'Topic card subtopic', value: 'subtopic' },
                { label: 'Search suggestion', value: 'suggestion' },
                { label: 'Custom query', value: 'custom' },
              ],
            },
            {
              name: 'ref',
              type: 'text',
              admin: {
                description:
                  'Id of the subtopic or suggestion in the Resource Directory.',
                condition: (_, sibling) => sibling?.kind !== 'custom',
              },
            },
            {
              name: 'label',
              type: 'text',
              admin: {
                description: 'Its name when the search was copied.',
                condition: (_, sibling) => sibling?.kind !== 'custom',
              },
            },
          ],
        },
      ],
    },
    {
      name: 'copy',
      type: 'group',
      label: 'Landing Page SEO template',
      fields: landingCopyFields('topic'),
    },
  ],
};
