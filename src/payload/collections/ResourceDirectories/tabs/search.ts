import { Field, Tab } from 'payload';
import { select } from 'payload/shared';

import { SearchCardComponentId } from '@/app/(app)/features/search/types/card-component-ids';

import {
  superAdminAccess,
  superAdminOrSupportOrTenantAccess,
} from '../../Users/access/roles';
import { customAttributeFields } from '../fields/customAttributeFields';
import {
  validateHotlineLabel,
  validateHotlineNumber,
} from '../fields/hotlineNumber';
import { MAX_HOTLINES } from '@/utils/hotlines';

import { getCustomLayoutComponentLabel } from './resource';

const CARD_COMPONENT_ID_OPTIONS = Object.values(SearchCardComponentId).map(
  (id) => ({
    label: getCustomLayoutComponentLabel(id),
    value: id,
  }),
);

const cardLayoutItemFields: Field[] = [
  {
    name: 'componentId',
    type: 'select',
    required: true,
    options: CARD_COMPONENT_ID_OPTIONS,
  },
  {
    name: 'customAttribute',
    type: 'group',
    admin: {
      condition: (_, siblingData: any) =>
        siblingData?.componentId === SearchCardComponentId.CUSTOM_ATTRIBUTE,
    },
    fields: customAttributeFields,
  },
];

export const search: Tab = {
  name: 'search',
  fields: [
    {
      type: 'group',
      name: 'texts',
      fields: [
        {
          type: 'group',
          label: 'Home and Search Bar',
          admin: {
            description:
              'Customize the main search heading and the placeholder text shown on the home page and within the primary search inputs.',
          },
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'title',
                  type: 'text',
                  localized: true,
                  access: {
                    create: superAdminOrSupportOrTenantAccess,
                    update: superAdminOrSupportOrTenantAccess,
                  },
                },
                {
                  name: 'queryInputPlaceholder',
                  type: 'text',
                  localized: true,
                  access: {
                    create: superAdminOrSupportOrTenantAccess,
                    update: superAdminOrSupportOrTenantAccess,
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'locationInputPlaceholder',
                  type: 'text',
                  localized: true,
                  access: {
                    create: superAdminOrSupportOrTenantAccess,
                    update: superAdminOrSupportOrTenantAccess,
                  },
                },
              ],
            },
          ],
        },
        {
          type: 'group',
          label: 'Search Suggestions',
          admin: {
            description:
              'Customize the section titles shown inside the search autocomplete dropdown beneath the main search field. These labels appear above grouped suggestions such as Suggestions, Categories, and Taxonomies/Services.',
          },
          fields: [
            {
              type: 'group',
              name: 'suggestionHeaders',
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'suggestions',
                      label: 'Suggestions Heading',
                      type: 'text',
                      localized: true,
                      admin: {
                        placeholder: 'Suggestions',
                        description:
                          'Shown above free-text search suggestions in the autocomplete dropdown.',
                      },
                      access: {
                        create: superAdminOrSupportOrTenantAccess,
                        update: superAdminOrSupportOrTenantAccess,
                      },
                    },
                    {
                      name: 'categories',
                      label: 'Topics Heading',
                      type: 'text',
                      localized: true,
                      admin: {
                        placeholder: 'Topics',
                        description:
                          'Deprecated: this value is now synced from Topics tab > Topics Heading Text.',
                        readOnly: true,
                      },
                      access: {
                        create: superAdminOrSupportOrTenantAccess,
                        update: superAdminOrSupportOrTenantAccess,
                      },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'taxonomies',
                      label: 'Taxonomies Heading',
                      type: 'text',
                      localized: true,
                      admin: {
                        placeholder: 'Taxonomies',
                        description:
                          'Shown above taxonomy matches in the autocomplete dropdown. This can be renamed to terms like Services.',
                      },
                      access: {
                        create: superAdminOrSupportOrTenantAccess,
                        update: superAdminOrSupportOrTenantAccess,
                      },
                    },
                    {
                      name: 'organizations',
                      label: 'Organizations Heading',
                      type: 'text',
                      localized: true,
                      admin: {
                        placeholder: 'Organizations',
                        description:
                          'Shown above organization matches in the autocomplete dropdown. Only visible when the Enable Organization Search feature flag is on.',
                      },
                      access: {
                        create: superAdminOrSupportOrTenantAccess,
                        update: superAdminOrSupportOrTenantAccess,
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          type: 'group',
          label: 'Search Results',
          admin: {
            description:
              'Customize text shown after a search is run, including the call to action on result cards and the fallback message displayed when no results are found.',
          },
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'viewDetailsText',
                  type: 'text',
                  localized: true,
                  admin: {
                    placeholder: 'See more',
                  },
                  access: {
                    create: superAdminOrSupportOrTenantAccess,
                    update: superAdminOrSupportOrTenantAccess,
                  },
                },
                {
                  name: 'viewDetailsButtonVariant',
                  type: 'select',
                  defaultValue: 'ghost',
                  options: [
                    {
                      label: 'Default',
                      value: 'default',
                    },
                    {
                      label: 'Secondary',
                      value: 'secondary',
                    },
                    {
                      label: 'Ghost',
                      value: 'ghost',
                    },
                    {
                      label: 'Link',
                      value: 'link',
                    },
                  ],
                  admin: {
                    description:
                      'Choose how the View Details action is displayed on search result cards.',
                  },
                  access: {
                    create: superAdminOrSupportOrTenantAccess,
                    update: superAdminOrSupportOrTenantAccess,
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'noResultsTitle',
                  label: 'No Results Heading',
                  type: 'text',
                  localized: true,
                  admin: {
                    placeholder: 'No results found matching your search',
                    description:
                      'Heading of the card shown when a search returns no results.',
                  },
                  access: {
                    create: superAdminOrSupportOrTenantAccess,
                    update: superAdminOrSupportOrTenantAccess,
                  },
                },
                {
                  name: 'noResultsFallbackText',
                  type: 'textarea',
                  localized: true,
                  admin: {
                    placeholder: 'Try a different search or filter',
                  },
                  access: {
                    create: superAdminOrSupportOrTenantAccess,
                    update: superAdminOrSupportOrTenantAccess,
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      type: 'group',
      name: 'searchSettings',
      fields: [
        {
          name: 'searchEngine',
          type: 'select',
          defaultValue: 'classic',
          options: [
            {
              label: 'Classic',
              value: 'classic',
            },
            {
              label: 'Hybrid',
              value: 'hybrid',
            },
            {
              label: 'AI Classification',
              value: 'ai_classification',
            },
          ],
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'pinnedResourcesMode',
          type: 'select',
          dbName: 'pinned_mode',
          defaultValue: 'boost',
          options: [
            {
              label: 'Ignore pinned status',
              value: 'ignore',
            },
            {
              label: 'Boost pinned resources in ranking',
              value: 'boost',
            },
            {
              label: 'Pinned first',
              value: 'top',
            },
          ],
          filterOptions: ({ data, options }) =>
            data?.featureFlags?.enableV2Api
              ? options.filter(
                  (option) =>
                    typeof option === 'string' || option.value !== 'boost',
                )
              : options,
          validate: (value: unknown, args: any) =>
            select(value as string, { ...args, filterOptions: undefined }),
          admin: {
            description:
              'How pinned resources are ranked, for every sort order. Ignore: pinned status is not used. Pinned first: pinned resources come first. Boost: with the Hybrid and AI Classification engines, pinned status adds to the relevance score, so pinned resources rank higher but do not always lead; the Classic engine has no score to add to, so Boost works like Pinned first there. On the v2 search API, Boost and Pinned first work the same: for a typed search a pinned resource leads only when it is a close match, and a sort the person picks wins.',
          },
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'resultsLimit',
          type: 'number',
          defaultValue: 25,
          min: 25,
          required: true,
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'radiusSelectValues',
          type: 'array',
          labels: {
            singular: 'Radius Option',
            plural: 'Radius Options',
          },
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
          fields: [
            {
              name: 'value',
              type: 'number',
              required: true,
            },
          ],
        },
        {
          admin: {
            description: 'Must match one of the radius values above',
          },
          name: 'defaultRadius',
          type: 'number',
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'radiusMatch',
          type: 'select',
          dbName: 'radius_match',
          label: 'Radius: what it reaches',
          defaultValue: 'located',
          options: [
            {
              label: 'Services with an address within the radius',
              value: 'located',
            },
            {
              label: 'Services whose service area reaches into the radius',
              value: 'serving',
            },
          ],
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          // Retired (ISS-2940): area searches list every resource serving or
          // located in the area. Hidden and unread; kept one release so an
          // older app or CMS still boots against this schema. Drop it next.
          name: 'areaMatchMode',
          type: 'select',
          dbName: 'area_match',
          label: 'Area search: which resources to list (retired)',
          defaultValue: 'located_or_serving',
          options: [
            { label: 'Located', value: 'located' },
            { label: 'Located or serving', value: 'located_or_serving' },
            { label: 'Serving', value: 'serving' },
          ],
          admin: { hidden: true },
        },
        {
          name: 'unlocatedInAreaSearch',
          type: 'select',
          dbName: 'unlocated',
          label: 'Area search: resources with no address and no service area',
          defaultValue: 'virtual',
          options: [
            {
              label: 'Leave them out',
              value: 'none',
            },
            {
              label: 'List virtual services only',
              value: 'virtual',
            },
            {
              label: 'List all of them',
              value: 'all',
            },
          ],
          admin: {
            description:
              'They cannot be placed in any area, so each one is listed in every area search or in none. A virtual service with no service area usually serves everyone. "All" also lists physical services that are missing their address.',
          },
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'groupV2ByService',
          type: 'checkbox',
          label: 'v2 results: one card per service',
          defaultValue: true,
          admin: {
            description:
              'v2 search only. Shows each service once, at its nearest location, with its other locations behind a "show more" button. Off: one card per location.',
          },
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'cutoffWindow',
          type: 'select',
          dbName: 'cutoff_window',
          label: 'v2 results: relevance cutoff',
          options: [
            { label: 'On: trim weak results', value: 'on' },
            { label: 'Off: list every match', value: 'off' },
            { label: 'Best and All lists', value: 'evidence' },
          ],
          admin: {
            description:
              'v2 search only. Empty is the same as On. Best and All gives each text search two lists: the services that match well, and every relevant service.',
          },
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'hotlines',
          type: 'array',
          label: 'Emergency hotlines',
          maxRows: MAX_HOTLINES,
          labels: { singular: 'Hotline', plural: 'Hotlines' },
          admin: {
            description:
              'Shown, in this order, only when a search looks like an emergency. Leave empty to use 988 (Crisis line) and 911 (Emergency). On the emergency question a list replaces both (the always-on line keeps 911 and 988): add 988 or 911 yourself if you want them shown.',
          },
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'label',
                  type: 'text',
                  required: true,
                  maxLength: 60,
                  validate: validateHotlineLabel,
                },
                {
                  name: 'number',
                  type: 'text',
                  required: true,
                  validate: validateHotlineNumber,
                },
              ],
            },
          ],
        },
      ],
    },
    {
      name: 'facetsImportExport',
      type: 'ui',
      admin: {
        components: {
          Field: {
            path: '@/payload/collections/ResourceDirectories/components/BulkCsvImportExport',
            clientProps: {
              kind: 'facets',
            },
          },
        },
      },
    },
    {
      name: 'facets',
      type: 'array',
      admin: {
        components: {
          RowLabel:
            '@/payload/collections/ResourceDirectories/components/FacetsRowLabel',
        },
      },
      labels: {
        singular: 'Facet',
        plural: 'Facets',
      },
      access: {
        create: superAdminOrSupportOrTenantAccess,
        update: superAdminOrSupportOrTenantAccess,
      },
      fields: [
        {
          name: 'name',
          type: 'text',
          localized: true,
        },
        {
          name: 'facet',
          type: 'text',
          required: true,
        },
        {
          name: 'showInDetails',
          type: 'checkbox',
          defaultValue: true,
        },
        {
          name: 'sortBy',
          type: 'select',
          defaultValue: 'count',
          admin: {
            description:
              'Count keeps API-provided order. Name sorts by localized label. Custom Value Order sorts by configured English/raw facet values. Day of Week sorts Sunday to Saturday and supports values like Sunday/Sun, Monday/Mon, etc.',
          },
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
          options: [
            {
              label: 'Count',
              value: 'count',
            },
            {
              label: 'Name',
              value: 'name',
            },
            {
              label: 'Custom Value Order',
              value: 'valueOrder',
            },
            {
              label: 'Day of Week',
              value: 'dayOfWeek',
            },
          ],
        },
        {
          name: 'valueOrder',
          type: 'array',
          label: 'Custom Value Order',
          admin: {
            condition: (_, siblingData) => siblingData?.sortBy === 'valueOrder',
            description:
              'Order values by English/raw facet values from the search API (e.g. Sunday|Monday...). Values not listed appear after listed values.',
          },
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
          fields: [
            {
              name: 'value',
              type: 'text',
              required: true,
            },
          ],
        },
        {
          name: 'excludeValues',
          type: 'array',
          label: 'Exclude Filter Values',
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
          fields: [
            {
              name: 'value',
              type: 'text',
              required: true,
            },
          ],
        },
      ],
    },
    {
      name: 'useCustomCardLayout',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description:
          'Enable custom layout for search result cards. When disabled, the default layout will be used.',
        components: {
          Field:
            '@/payload/collections/ResourceDirectories/components/UseCustomCardLayoutField',
        },
      },
      access: {
        create: superAdminAccess,
        update: superAdminAccess,
      },
    },
    {
      name: 'cardLayout',
      type: 'array',
      label: 'Card Layout',
      admin: {
        condition: (_, siblingData) => siblingData.useCustomCardLayout === true,
        description: 'Configure the layout components for search result cards',
        components: {
          RowLabel:
            '@/payload/collections/ResourceDirectories/components/ResourceLayoutRowLabel',
        },
      },
      access: {
        create: superAdminAccess,
        update: superAdminAccess,
      },
      fields: cardLayoutItemFields,
    },
    {
      type: 'group',
      name: 'map',
      access: {
        create: superAdminAccess,
        update: superAdminAccess,
      },
      fields: [
        {
          name: 'center',
          type: 'code',
          required: true,
        },
        {
          name: 'zoom',
          type: 'number',
          required: true,
        },
      ],
    },
  ],
};
