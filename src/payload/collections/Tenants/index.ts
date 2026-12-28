import type { CollectionConfig } from 'payload';

import { defaultLocale, locales } from '@/payload/i18n/locales';

import { invalidateApiCache } from '../ResourceDirectories/hooks/invalidateApiCache';
import {
  superAdminAccess,
  superAdminOrSupportAccess,
} from '../Users/access/roles';
import { tenantAdminOfThisSiteFieldAccess } from './access/tenantAdminField';
import { updateAndDeleteAccess } from './access/updateAndDelete';
import { createUmamiWebsite } from './hooks/createUmamiWebsite';
import { pushEnabledLocalesToCacheAfterChangeHook } from './hooks/pushEnabledLocalesToCache';
import { pushPublicAppConfigFromTenant } from '../ResourceDirectories/hooks/pushPublicAppConfigToCache';
import { pushRealmIdToCacheAfterChangeHook } from './hooks/pushRealmIdToCache';
import { pushAnalyticsConfigToCacheAfterChangeHook } from './hooks/pushAnalyticsConfig';
import { removeRelatedResources } from './hooks/removeRelatedResources';
import { revalidateCache } from './hooks/revalidateCache';
import { seoSettingsAvailable } from './utils/seoSettingsAvailable';
import { hasResourceDirectory } from './validators/hasResourceDirectory';
import { validateBotPolicyField } from './validators/validateBotPolicy';
import { bulkSetTenantApiKeys } from '@/payload/endpoints/bulkSetTenantApiKeys';

export const Tenants: CollectionConfig = {
  slug: 'tenants',
  defaultSort: 'name',
  labels: {
    singular: 'Site',
    plural: 'Sites',
  },
  access: {
    create: superAdminAccess,
    delete: updateAndDeleteAccess,
    update: updateAndDeleteAccess,
  },
  admin: {
    useAsTitle: 'name',
  },
  hooks: {
    afterChange: [
      revalidateCache,
      pushRealmIdToCacheAfterChangeHook,
      pushEnabledLocalesToCacheAfterChangeHook,
      pushAnalyticsConfigToCacheAfterChangeHook,
      pushPublicAppConfigFromTenant,
      invalidateApiCache,
      createUmamiWebsite,
    ],
    beforeDelete: [removeRelatedResources],
    afterDelete: [revalidateCache],
  },
  endpoints: [bulkSetTenantApiKeys],
  fields: [
    {
      type: 'ui',
      name: 'tenantActions',
      admin: {
        position: 'above',
        components: {
          Field: '@/payload/collections/Tenants/components/TenantActions',
        },
        disableListColumn: true,
      },
    },
    {
      name: 'id',
      type: 'text',
      required: true,
      unique: true,
      access: {
        update: superAdminAccess,
        create: superAdminAccess,
      },
    },
    {
      name: 'name',
      type: 'text',
      required: true,
      unique: true,
      access: {
        update: superAdminOrSupportAccess,
        create: superAdminOrSupportAccess,
      },
    },
    {
      name: 'trustedDomains',
      type: 'array',
      required: false,
      defaultValue: [],
      access: {
        update: superAdminAccess,
        create: superAdminAccess,
      },
      fields: [
        {
          name: 'domain',
          type: 'text',
          required: true,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          // Don't use `locales` here, it breaks Drizzle relation
          name: 'enabledLocales',
          type: 'select',
          required: true,
          hasMany: true,
          defaultValue: defaultLocale,
          options: locales,
          access: {
            update: superAdminAccess,
            create: superAdminAccess,
          },
        },
        {
          name: 'defaultLocale',
          type: 'select',
          required: true,
          defaultValue: defaultLocale,
          options: locales,
          access: {
            update: superAdminAccess,
            create: superAdminAccess,
          },
        },
      ],
    },
    {
      name: 'services',
      label: 'Services',
      type: 'group',
      required: true,
      admin: {
        components: {
          Cell: '@/payload/collections/Tenants/components/ServicesCell',
        },
      },
      access: {
        create: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'resourceDirectory',
              label: 'Resource Directory',
              type: 'checkbox',
              defaultValue: false,
              validate: hasResourceDirectory,
            },
          ],
        },
      ],
    },
    {
      // Shown instead of the group below when search engines are shut out of
      // the whole deployment (dev): there the SEO choices have no effect.
      name: 'seoUnavailable',
      type: 'ui',
      admin: {
        condition: () => !seoSettingsAvailable(),
        components: {
          Field:
            '@/payload/collections/Tenants/components/SeoSettingsUnavailable',
        },
      },
    },
    {
      name: 'seo',
      label: 'SEO Settings',
      type: 'group',
      admin: {
        condition: () => seoSettingsAvailable(),
      },
      access: {
        create: superAdminOrSupportAccess,
        read: () => true,
        update: superAdminOrSupportAccess,
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'noindex',
              label: 'Hide this site from search engines',
              type: 'checkbox',
              defaultValue: false,
              admin: {
                description:
                  "Keeps this site out of Google and other search results — useful while it's still being built, not yet ready to launch, or kept behind a login, so it isn't found before you intend it to be. Applies to your live site; staging and preview are always kept private. This asks reputable search engines not to list your pages; separately, and always on, our built-in protections keep your directory from being harvested by automated scrapers — so your information reaches real people using it fairly, not outside businesses repackaging it in their own products.",
              },
            },
          ],
        },
        {
          // docs/bot-policy.md: only this site's choices are stored; the
          // effective policy is resolved per request from the catalog.
          name: 'botPolicy',
          label: 'Bots and crawlers',
          type: 'json',
          validate: validateBotPolicyField,
          admin: {
            components: {
              Field: '@/payload/components/BotPolicyField',
            },
          },
        },
      ],
    },
    {
      name: 'auth',
      type: 'group',
      access: {
        create: superAdminAccess,
        read: superAdminAccess,
        update: superAdminAccess,
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'realmId',
              type: 'text',
              required: true,
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'keycloakSecret',
              type: 'text',
            },
            {
              name: 'nextAuthSecret',
              type: 'text',
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'requiresLogin',
              type: 'checkbox',
              defaultValue: false,
              admin: {
                description:
                  '⚠️ WARNING: Enabling this will make the website private. Only authenticated users will be able to access it. Use this setting with caution.',
              },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'publicPages',
              type: 'select',
              hasMany: true,
              defaultValue: [],
              options: [
                { label: 'Home', value: 'home' },
                { label: 'Search results', value: 'search-results' },
                { label: 'Resource detail', value: 'resource-detail' },
                { label: 'Favorites list', value: 'favorites-list' },
              ],
              admin: {
                description:
                  'When the site requires login, these page types remain publicly accessible without authentication.',
                condition: (data, siblingData) =>
                  siblingData?.requiresLogin || data?.auth?.requiresLogin,
              },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'allowedEmailDomains',
              type: 'array',
              fields: [
                {
                  name: 'domain',
                  type: 'text',
                  required: true,
                },
              ],
              admin: {
                condition: (data, siblingData) =>
                  siblingData?.requiresLogin || data?.auth?.requiresLogin,
              },
            },
          ],
        },
      ],
    },
    {
      // docs/dev-access-gate.md: people outside the CMS who may open this
      // Site's development site. Read by the CMS when it emails a code.
      name: 'devSiteAccess',
      type: 'group',
      label: 'Development site access',
      access: {
        create: tenantAdminOfThisSiteFieldAccess,
        read: tenantAdminOfThisSiteFieldAccess,
        update: tenantAdminOfThisSiteFieldAccess,
      },
      admin: {
        description:
          "The development (test) version of this site asks visitors for a code sent to their email. This site's CMS users always get one. Add anyone else who should see it, such as partners or frontline staff testing it. Has no effect on the live site.",
      },
      fields: [
        {
          name: 'visitors',
          label: 'Dev site visitors',
          type: 'array',
          labels: { singular: 'Visitor', plural: 'Visitors' },
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'email',
                  type: 'email',
                  required: true,
                  hooks: {
                    beforeValidate: [
                      ({ value }) =>
                        typeof value === 'string'
                          ? value.trim().toLowerCase()
                          : value,
                    ],
                  },
                },
                {
                  name: 'note',
                  type: 'text',
                  admin: {
                    description: 'Who they are, for your own reference.',
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      name: 'api',
      type: 'group',
      label: 'API Settings',
      access: {
        create: superAdminAccess,
        read: superAdminAccess,
        update: superAdminAccess,
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'apiKey',
              type: 'text',
              label: 'API Key',
              admin: {
                description:
                  "Used to authenticate this tenant's requests to the Norse API (sent as the x-api-key header).",
              },
            },
          ],
        },
      ],
    },
    {
      name: 'common',
      type: 'group',
      label: 'Common Settings',
      access: {
        create: superAdminOrSupportAccess,
        read: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
      fields: [
        {
          name: 'gtmContainerId',
          type: 'text',
        },
        {
          name: 'matomoContainerUrl',
          type: 'text',
        },
      ],
    },
    {
      name: 'analytics',
      type: 'group',
      label: 'Analytics Settings',
      access: {
        create: superAdminOrSupportAccess,
        read: () => true,
        update: superAdminOrSupportAccess,
      },
      fields: [
        {
          name: 'umamiWebsiteId',
          type: 'text',
          label: 'Main website',
        },
        {
          name: 'additionalWebsiteIds',
          type: 'array',
          label: 'Other websites',
          fields: [
            {
              name: 'websiteId',
              type: 'text',
              required: true,
            },
          ],
        },
        {
          name: 'apiKey',
          type: 'text',
          label: 'API Key',
          access: { read: superAdminOrSupportAccess },
          admin: {
            description: 'Api key for accessing analytics data in Norse API',
          },
        },
      ],
    },
    {
      name: 'sms',
      type: 'group',
      label: 'SMS Settings',
      access: {
        create: superAdminOrSupportAccess,
        // Holds the provider's credentials.
        read: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
      fields: [
        {
          name: 'smsProvider',
          type: 'select',
          label: 'SMS Provider',
          options: ['Twilio', 'EMS'],
          defaultValue: 'Twilio',
        },
        {
          name: 'twilio',
          type: 'group',
          label: 'Twilio Settings',
          admin: {
            condition: (data, siblingData) =>
              siblingData?.smsProvider === 'Twilio',
          },
          fields: [
            {
              name: 'phoneNumber',
              type: 'text',
            },
            {
              name: 'apiKey',
              type: 'text',
              admin: {
                description: 'Random string',
              },
            },
            {
              name: 'apiKeySid',
              type: 'text',
              admin: {
                description: "Starts with 'SK' followed by random string",
              },
            },
            {
              name: 'accountSid',
              type: 'text',
              admin: {
                description: "Starts with 'AC' followed by random string",
              },
            },
          ],
        },
        {
          name: 'ems',
          type: 'group',
          label: 'EMS Settings',
          admin: {
            condition: (data, siblingData) =>
              siblingData?.smsProvider === 'EMS',
          },
          fields: [
            {
              name: 'apiKey',
              type: 'text',
            },
            {
              name: 'shortCode',
              type: 'text',
            },
            {
              name: 'keyword',
              type: 'text',
            },
          ],
        },
      ],
    },
  ],
};
