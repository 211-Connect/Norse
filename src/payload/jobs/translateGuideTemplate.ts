import type { Payload, TaskConfig } from 'payload';
import { retry } from 'radash';

import {
  maskTemplateTags,
  unmaskTemplateTags,
} from '@/app/(app)/features/landing-pages/lib/templateTags';
import { createLogger } from '@/lib/logger';

import { defaultLocale } from '../i18n/locales';
import { batchTranslate } from '../services/translationService';

const log = createLogger('translateGuideTemplate');

type Text = string | null | undefined;

/** The translated texts of a guide template, in one locale. */
export type GuideTemplateTexts = {
  name?: Text;
  description?: Text;
  sections?:
    { id?: string | null; heading?: Text; description?: Text }[] | null;
};

/**
 * A translated text: `name`, `description`, or a section's `heading` or
 * `description` by row id, e.g. `sections.65f…:heading`. Row ids, not
 * indexes, so a reorder before the job runs can't swap the texts.
 */
export type GuideTextPath = string;

const SECTION_FIELDS = ['heading', 'description'] as const;
type SectionField = (typeof SECTION_FIELDS)[number];

const sectionPath = (id: string, field: SectionField) =>
  `sections.${id}:${field}`;

const parseSectionPath = (
  path: GuideTextPath,
): { id: string; field: SectionField } | null => {
  const match = /^sections\.([^:]+):(heading|description)$/.exec(path);
  return match ? { id: match[1], field: match[2] as SectionField } : null;
};

const clean = (value: Text) => value?.trim() || null;

/**
 * The texts a default-locale save changed: new or edited ones, and ones it
 * emptied (a description emptied in English is emptied everywhere). `before`
 * is null on create.
 */
export function changedGuideTexts(
  before: GuideTemplateTexts | null,
  after: GuideTemplateTexts,
): GuideTextPath[] {
  const paths: GuideTextPath[] = [];
  for (const field of ['name', 'description'] as const) {
    const now = clean(after[field]);
    if (!before ? now : now !== clean(before[field])) paths.push(field);
  }
  const previous = new Map(
    (before?.sections ?? []).map((section) => [section.id, section]),
  );
  for (const section of after.sections ?? []) {
    if (!section.id) continue;
    const old = previous.get(section.id);
    for (const field of SECTION_FIELDS) {
      const now = clean(section[field]);
      if (old ? now !== clean(old[field]) : now) {
        paths.push(sectionPath(section.id, field));
      }
    }
  }
  return paths;
}

type Localized = Partial<Record<string, string | null>>;
type LocalizedSection = Record<string, unknown> & {
  id: string;
  heading?: Localized | null;
  description?: Localized | null;
};
type LocalizedTemplate = Record<string, unknown> & {
  tenant: unknown;
  updatedAt: string;
  name?: Localized | null;
  description?: Localized | null;
  sections?: LocalizedSection[] | null;
};

/**
 * Make the job's writes invisible to the editor: Payload stamps `updatedAt`
 * and saves a version on every update, so an open edit view would show
 * "Document modified" on its next edit, and each save would cost one version
 * per locale of the 50 kept. Puts back the editor's `updatedAt` and deletes
 * the job's versions, unless someone saved meanwhile (then both stay).
 */
async function hideTranslationWrites(
  payload: Payload,
  id: number,
  editorUpdatedAt: string,
  jobUpdatedAt: string,
  startedAt: string,
): Promise<void> {
  const current = await payload.findByID({
    collection: 'guide-templates',
    id,
    depth: 0,
    select: { updatedAt: true },
  });
  if (current.updatedAt !== jobUpdatedAt) return;
  await payload.db.updateOne({
    collection: 'guide-templates',
    id,
    data: { updatedAt: editorUpdatedAt },
    returning: false,
  });
  await payload.db.deleteVersions({
    collection: 'guide-templates',
    where: {
      and: [
        { parent: { equals: id } },
        { createdAt: { greater_than_equal: startedAt } },
      ],
    },
  });
}

/** The default-locale text at `path`, or undefined when the path is gone. */
function sourceText(doc: LocalizedTemplate, path: GuideTextPath): Text {
  if (path === 'name' || path === 'description') {
    return doc[path]?.[defaultLocale] ?? null;
  }
  const parsed = parseSectionPath(path);
  const section = parsed && doc.sections?.find((s) => s.id === parsed.id);
  return section ? (section[parsed.field]?.[defaultLocale] ?? null) : undefined;
}

/**
 * Translates a guide template's name, description and section texts from
 * English into every other locale the tenant has (docs/guides.md, Languages).
 * Only the texts the save changed (`paths`); a text emptied in English is
 * emptied in every locale. Sections are saved whole per locale, with the
 * locale's untouched texts kept, because an array saved in one locale
 * replaces that locale's values of every row.
 */
export const translateGuideTemplate: TaskConfig<'translateGuideTemplate'> = {
  slug: 'translateGuideTemplate',
  retries: 2,
  inputSchema: [
    { name: 'templateId', type: 'number', required: true },
    { name: 'paths', type: 'json', required: true },
  ],
  outputSchema: [{ name: 'translated', type: 'number', required: true }],
  handler: async ({ input, req }) => {
    const { payload } = req;
    const startedAt = new Date().toISOString();
    const paths = (
      Array.isArray(input.paths) ? input.paths : []
    ) as GuideTextPath[];
    const template = (await payload.findByID({
      collection: 'guide-templates',
      id: input.templateId,
      locale: 'all',
      depth: 0,
    })) as unknown as LocalizedTemplate;
    const tenantId =
      typeof template.tenant === 'object' && template.tenant
        ? (template.tenant as { id: string }).id
        : (template.tenant as string);
    const tenant = await payload.findByID({
      collection: 'tenants',
      id: tenantId,
      depth: 0,
    });
    const targets = ((tenant.enabledLocales ?? []) as string[]).filter(
      (locale) => locale !== defaultLocale,
    );

    const live = paths.filter(
      (path) => sourceText(template, path) !== undefined,
    );
    const cleared = new Set(
      live.filter((path) => !clean(sourceText(template, path))),
    );
    const requests = targets.flatMap((locale) =>
      live
        .filter((path) => !cleared.has(path))
        .map((path) => {
          const masked = maskTemplateTags(sourceText(template, path)!);
          return { id: `${locale}|${path}`, locale, path, masked };
        }),
    );
    if (requests.length === 0 && cleared.size === 0) {
      return { output: { translated: 0 } };
    }

    const results = requests.length
      ? await retry({ times: 3, delay: 1000 }, () =>
          batchTranslate(
            'google',
            requests.map((r) => ({
              id: r.id,
              text: r.masked.text,
              targetLocale: r.locale,
            })),
          ),
        )
      : [];
    const byId = new Map(results.map((r) => [r.id, r.translatedText]));

    let lastUpdatedAt: string | undefined;
    for (const locale of targets) {
      const texts = new Map<GuideTextPath, string | null>(
        [...cleared].map((path) => [path, null]),
      );
      for (const r of requests.filter((r) => r.locale === locale)) {
        const translated = byId.get(r.id);
        if (translated) {
          texts.set(r.path, unmaskTemplateTags(translated, r.masked.tags));
        }
      }
      if (texts.size === 0) continue;

      const data: Record<string, unknown> = {};
      if (texts.has('name') && texts.get('name')) data.name = texts.get('name');
      if (texts.has('description')) data.description = texts.get('description');
      const sectionsChanged = [...texts.keys()].some((path) =>
        path.startsWith('sections.'),
      );
      if (sectionsChanged) {
        data.sections = (template.sections ?? []).map((section) => {
          const text = (field: SectionField) => {
            const path = sectionPath(section.id, field);
            if (texts.has(path)) return texts.get(path) ?? null;
            // Untouched: this locale's own text, else English for a required
            // heading the locale never had.
            const own = section[field]?.[locale];
            if (own) return own;
            return field === 'heading'
              ? (section.heading?.[defaultLocale] ?? null)
              : null;
          };
          return {
            ...section,
            heading: text('heading'),
            description: text('description'),
          };
        });
      }
      if (Object.keys(data).length === 0) continue;
      // No `req`: jobs of one run share it, and a Local API call writes its
      // `locale` onto it (see translateLandingTopic).
      const updated = await payload.update({
        collection: 'guide-templates',
        id: input.templateId,
        locale: locale as never,
        data,
        context: { skipGuideTemplateTranslation: true },
      });
      lastUpdatedAt = updated.updatedAt;
    }

    if (lastUpdatedAt) {
      await hideTranslationWrites(
        payload,
        input.templateId,
        template.updatedAt,
        lastUpdatedAt,
        startedAt,
      );
    }

    log.info(
      {
        templateId: input.templateId,
        locales: targets.length,
        texts: requests.length,
      },
      'Guide template translated',
    );
    return { output: { translated: requests.length } };
  },
};
