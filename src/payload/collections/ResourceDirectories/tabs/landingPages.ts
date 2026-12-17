import type { JSONFieldValidation, Tab } from 'payload';

import { defaultLocale, locales } from '@/payload/i18n/locales';

import { landingCopyFields } from '../../LandingPages/copyFields';
import {
  superAdminOrSupportAccess,
  superAdminOrSupportOrTenantAccess,
} from '../../Users/access/roles';

const REGION_ID = /^(state:[A-Z]{2}|county:\d{5}|place:\d{7})$/;

/** The stored selection must be a list of regions the planner can read. */
const validateRegions: JSONFieldValidation = (value) => {
  if (value === null || value === undefined) return true;
  if (!Array.isArray(value)) return 'Regions must be a list.';
  for (const region of value as Record<string, unknown>[]) {
    if (
      typeof region?.id !== 'string' ||
      !REGION_ID.test(region.id) ||
      !['state', 'county', 'place'].includes(region.type as string) ||
      typeof region.name !== 'string' ||
      typeof region.state !== 'string'
    ) {
      return `Invalid region: ${JSON.stringify(region)}`;
    }
  }
  return true;
};

/**
 * The coverage minimums change what search engines see: Connect211 sets
 * them; tenant admins see them read-only.
 */
const minimumAccess = {
  create: superAdminOrSupportAccess,
  update: superAdminOrSupportAccess,
};

/**
 * SEO landing pages for this Resource Directory (docs/landing-pages.md).
 * Hidden until `featureFlags.enableLandingPages` is on. Saving never changes
 * pages; the generation job does, on Apply changes.
 */
export const landingPages: Tab = {
  name: 'landingPages',
  label: 'Landing Pages',
  admin: {
    condition: (data) => Boolean(data?.featureFlags?.enableLandingPages),
  },
  fields: [
    {
      name: 'landingSummary',
      type: 'ui',
      admin: {
        condition: (data) => Boolean(data?.featureFlags?.enableLandingPages),
        components: {
          Field:
            '@/payload/collections/LandingPages/components/LandingSummaryCard',
        },
      },
    },
    {
      name: 'regions',
      type: 'json',
      validate: validateRegions,
      access: {
        create: superAdminOrSupportOrTenantAccess,
        update: superAdminOrSupportOrTenantAccess,
      },
      admin: {
        condition: (data) => Boolean(data?.featureFlags?.enableLandingPages),
        components: {
          Field:
            '@/payload/collections/LandingPages/components/RegionPickerField',
        },
      },
    },
    {
      name: 'landingTopics',
      type: 'ui',
      admin: {
        condition: (data) => Boolean(data?.featureFlags?.enableLandingPages),
        components: {
          Field:
            '@/payload/collections/LandingPages/components/LandingTopicsField',
        },
      },
    },
    {
      name: 'indexedLocales',
      label: 'Languages for search engines',
      type: 'select',
      hasMany: true,
      options: locales,
      defaultValue: [defaultLocale],
      access: minimumAccess,
      admin: {
        condition: (data) => Boolean(data?.featureFlags?.enableLandingPages),
        description:
          'Only these languages are in sitemap.xml, the HTML sitemap and the pages’ hreflang links. Landing pages in other languages still work for visitors, with noindex, nofollow. Empty: the default language only.',
      },
    },
    {
      type: 'collapsible',
      label: 'Coverage',
      admin: {
        initCollapsed: false,
        condition: (data) => Boolean(data?.featureFlags?.enableLandingPages),
        description:
          'What happens to pages with few results, from the counts taken nightly and after Apply changes. 0 turns a minimum off.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'indexMinResults',
              label: 'Minimum results to be indexed',
              type: 'number',
              min: 0,
              defaultValue: 0,
              access: minimumAccess,
              admin: {
                step: 1,
                width: '50%',
                description:
                  'Pages with fewer results get noindex and are left out of sitemaps and links. 1: only pages with at least one result are indexed.',
              },
            },
            {
              name: 'redirectMinResults',
              label: 'Minimum results before redirecting to a bigger area',
              type: 'number',
              min: 0,
              defaultValue: 0,
              access: minimumAccess,
              admin: {
                step: 1,
                width: '50%',
                description:
                  'City and county pages with fewer results send visitors to the county, else the state page, with a note. 1: only pages with no results redirect.',
              },
            },
          ],
        },
        {
          name: 'coverageImpact',
          type: 'ui',
          admin: {
            components: {
              Field:
                '@/payload/collections/LandingPages/components/LandingCoverageImpact',
            },
          },
        },
        {
          name: 'coverageEmail',
          label: 'Coverage email',
          type: 'group',
          admin: {
            description:
              'A list of pages with few results, so you can see where resources are missing. Sent at about 4am Eastern time; nothing is sent without recipients.',
          },
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
          fields: [
            {
              name: 'recipients',
              type: 'array',
              // The default table name passes Postgres's 63-character limit.
              dbName: 'rds_lp_email_recipients',
              maxRows: 20,
              labels: { singular: 'Recipient', plural: 'Recipients' },
              fields: [{ name: 'email', type: 'email', required: true }],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'minResults',
                  label: 'List pages with fewer results than',
                  type: 'number',
                  min: 0,
                  defaultValue: 1,
                  admin: { step: 1, width: '50%' },
                },
                {
                  name: 'frequency',
                  type: 'select',
                  defaultValue: 'weekly',
                  options: [
                    { label: 'Daily', value: 'daily' },
                    { label: 'Weekly (Mondays)', value: 'weekly' },
                    { label: 'Monthly (the 1st)', value: 'monthly' },
                  ],
                  admin: { width: '50%' },
                },
              ],
            },
            {
              name: 'sendCoverageEmail',
              type: 'ui',
              admin: {
                components: {
                  Field:
                    '@/payload/collections/LandingPages/components/LandingCoverageEmailSend',
                },
              },
            },
            {
              name: 'lastSentAt',
              type: 'date',
              admin: { hidden: true },
            },
          ],
        },
      ],
    },
    {
      name: 'templates',
      type: 'group',
      label: 'Landing Page SEO template',
      admin: {
        condition: (data) => Boolean(data?.featureFlags?.enableLandingPages),
      },
      fields: landingCopyFields('template'),
    },
  ],
};
