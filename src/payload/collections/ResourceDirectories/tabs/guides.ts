import type { Tab } from 'payload';

import { validateRegions } from '@/payload/utilities/validateRegions';

import { superAdminOrSupportOrTenantAccess } from '../../Users/access/roles';

const guidesOn = (data: Record<string, any> | undefined) =>
  Boolean(data?.featureFlags?.enableGuides);

const tenantEditable = {
  create: superAdminOrSupportOrTenantAccess,
  update: superAdminOrSupportOrTenantAccess,
};

/**
 * Printable guides for this Resource Directory (docs/guides.md): where the
 * home page shows them, the copy above them and which areas visitors can
 * pick. The guides themselves are `guide-templates` documents. Hidden until
 * `featureFlags.enableGuides` is on.
 */
export const guides: Tab = {
  name: 'guides',
  label: 'Guides',
  admin: {
    condition: guidesOn,
  },
  fields: [
    {
      name: 'guideTemplatesSummary',
      type: 'ui',
      admin: {
        condition: guidesOn,
        components: {
          Field:
            '@/payload/collections/Guides/components/GuideTemplatesSummary',
        },
      },
    },
    {
      type: 'collapsible',
      label: 'Home page',
      admin: { initCollapsed: false, condition: guidesOn },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'homePlacement',
              label: 'Home page placement',
              type: 'select',
              required: true,
              defaultValue: 'below_topics',
              access: tenantEditable,
              options: [
                { label: 'Below topics', value: 'below_topics' },
                { label: 'Above topics', value: 'above_topics' },
                {
                  label: 'Hidden (Guides page and menu link only)',
                  value: 'hidden',
                },
              ],
              admin: {
                width: '34%',
                description:
                  'Where the short guides section sits on the home page. The Guides page is always there.',
              },
            },
            {
              name: 'homeLayout',
              label: 'Home page layout',
              type: 'select',
              required: true,
              defaultValue: 'carousel',
              access: tenantEditable,
              options: [
                { label: 'Carousel', value: 'carousel' },
                { label: 'Grid', value: 'grid' },
              ],
              admin: {
                width: '33%',
                condition: (data) =>
                  guidesOn(data) && data?.guides?.homePlacement !== 'hidden',
                description:
                  'Carousel: picture cards, three at a time, with arrows. Grid: compact cards, all at once.',
              },
            },
            {
              name: 'homeLimit',
              label: 'Guides on the home page',
              type: 'number',
              required: true,
              min: 1,
              max: 12,
              defaultValue: 4,
              access: tenantEditable,
              admin: {
                step: 1,
                width: '33%',
                condition: (data) =>
                  guidesOn(data) && data?.guides?.homePlacement !== 'hidden',
                description:
                  'The guides ticked "Show on home page", else the first ones in order. "See all guides" links to the rest.',
              },
            },
          ],
        },
        {
          name: 'showInHeaderMenu',
          label: 'Add "Guides" to the header menu',
          type: 'checkbox',
          defaultValue: true,
          access: tenantEditable,
        },
      ],
    },
    {
      name: 'texts',
      type: 'group',
      label: 'Texts',
      admin: {
        condition: guidesOn,
        description:
          'Shown on the Guides page and above the home page section. Written in English and translated automatically.',
      },
      access: tenantEditable,
      fields: [
        {
          name: 'heading',
          type: 'text',
          localized: true,
          admin: { placeholder: 'Printable guides' },
        },
        {
          name: 'intro',
          type: 'textarea',
          localized: true,
          admin: {
            placeholder:
              'Free, printable lists of local services. Choose a guide, pick your area, print or download.',
          },
        },
        {
          name: 'organizationLink',
          label: 'Link for organizations',
          type: 'text',
          localized: true,
          admin: {
            placeholder:
              'Need a branded directory for your organization? Create your own',
            description:
              'Leads to printable directories. Shown only when "Show the link for organizations" is on.',
          },
        },
      ],
    },
    {
      name: 'showOrganizationLink',
      label: 'Show the link for organizations',
      type: 'checkbox',
      defaultValue: false,
      access: tenantEditable,
      admin: {
        condition: guidesOn,
        description:
          'Needs Printable Directories turned on for this Resource Directory.',
      },
    },
    {
      type: 'collapsible',
      label: 'Areas',
      admin: { initCollapsed: false, condition: guidesOn },
      fields: [
        {
          name: 'regionSource',
          label: 'Areas visitors can choose',
          type: 'select',
          required: true,
          defaultValue: 'landing_pages',
          access: tenantEditable,
          options: [
            { label: 'Same as landing pages', value: 'landing_pages' },
            { label: 'Custom list', value: 'custom' },
          ],
          admin: {
            description:
              'The states, counties and cities offered in the guide dialog, and from which ready-made guides are picked.',
          },
        },
        {
          name: 'regions',
          type: 'json',
          validate: validateRegions,
          access: tenantEditable,
          admin: {
            condition: (data) =>
              guidesOn(data) && data?.guides?.regionSource === 'custom',
            components: {
              Field: {
                path: '@/payload/collections/LandingPages/components/RegionPickerField',
                clientProps: {
                  title: 'Custom list',
                  description:
                    'The states, counties and cities visitors can choose for a guide.',
                  stateNote: 'whole state offered',
                  removeConfirm:
                    'Remove {state} and all its counties and cities from the list?',
                },
              },
            },
          },
        },
      ],
    },
  ],
};
