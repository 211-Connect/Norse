import { Tab } from 'payload';

import {
  superAdminOrSupportAccess,
  superAdminOrSupportOrTenantAccess,
} from '../../Users/access/roles';

export const brand: Tab = {
  name: 'brand',
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'logo',
          type: 'upload',
          relationTo: 'tenant-media',
          required: true,
          access: {
            update: superAdminOrSupportOrTenantAccess,
            create: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'favicon',
          type: 'upload',
          relationTo: 'tenant-media',
          required: true,
          access: {
            update: superAdminOrSupportOrTenantAccess,
            create: superAdminOrSupportOrTenantAccess,
          },
          admin: {
            components: {
              Label: '@/payload/components/LabelInfoTooltip',
            },
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'hero',
          label: 'Hero Image',
          type: 'upload',
          relationTo: 'tenant-media',
          access: {
            update: superAdminOrSupportOrTenantAccess,
            create: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'openGraph',
          type: 'upload',
          relationTo: 'tenant-media',
          access: {
            update: superAdminOrSupportOrTenantAccess,
            create: superAdminOrSupportOrTenantAccess,
          },
          admin: {
            components: {
              Label: '@/payload/components/LabelInfoTooltip',
            },
          },
        },
      ],
    },
    {
      name: 'showHomePageTour',
      type: 'checkbox',
      label: 'Show home page tour',
      defaultValue: false,
      admin: {
        description:
          'Shows a "Take a tour" button on the home page that walks visitors through the search bar.',
      },
      access: {
        create: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'phoneNumber',
          type: 'text',
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
          admin: {
            description:
              'Optional. Shown on the no-results card and inserted wherever content uses {phone}.',
          },
        },
        {
          name: 'email',
          type: 'email',
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
          admin: {
            description: 'Optional. Inserted wherever content uses {email}.',
          },
        },
      ],
    },
    {
      type: 'group',
      name: 'theme',
      required: true,
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'primaryColor',
              type: 'text',
              required: true,
              admin: {
                components: {
                  Field: '@/payload/components/ColorPicker',
                },
              },
              access: {
                update: superAdminOrSupportOrTenantAccess,
                create: superAdminOrSupportOrTenantAccess,
              },
            },
            {
              name: 'secondaryColor',
              type: 'text',
              required: true,
              admin: {
                components: {
                  Field: '@/payload/components/ColorPicker',
                },
              },
              access: {
                update: superAdminOrSupportOrTenantAccess,
                create: superAdminOrSupportOrTenantAccess,
              },
            },
            {
              name: 'borderRadius',
              type: 'text',
              required: true,
              access: {
                update: superAdminOrSupportOrTenantAccess,
                create: superAdminOrSupportOrTenantAccess,
              },
            },
          ],
        },
      ],
    },
    {
      type: 'group',
      name: 'meta',
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'title',
              type: 'text',
              localized: true,
              access: {
                update: superAdminOrSupportOrTenantAccess,
                create: superAdminOrSupportOrTenantAccess,
              },
            },
            {
              name: 'description',
              type: 'text',
              localized: true,
              access: {
                update: superAdminOrSupportOrTenantAccess,
                create: superAdminOrSupportOrTenantAccess,
              },
            },
          ],
        },
      ],
    },
    {
      type: 'group',
      name: 'printableDocuments',
      label: 'Printable documents',
      fields: [
        {
          name: 'ctaText',
          type: 'text',
          localized: true,
          admin: {
            placeholder: 'Dial 2-1-1',
            description:
              'Leave blank to use the default "Dial 2-1-1" label (or locale equivalent)',
          },
          access: {
            update: superAdminOrSupportOrTenantAccess,
            create: superAdminOrSupportOrTenantAccess,
          },
        },
      ],
    },
  ],
};
