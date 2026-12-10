import { Tab } from 'payload';

import { customMenuField } from '@/payload/fields/customMenuField';
import { generateUrlFields } from '@/payload/fields/urlField';

import {
  superAdminOrSupportAccess,
  superAdminOrSupportOrTenantAccess,
} from '../../Users/access/roles';

export const header: Tab = {
  name: 'header',
  fields: [
    {
      name: 'position',
      type: 'select',
      defaultValue: 'sticky',
      options: [
        {
          label: 'Sticky',
          value: 'sticky',
        },
        {
          label: 'Static',
          value: 'static',
        },
      ],
      admin: {
        description:
          'Controls whether the header sticks to the top when scrolling or stays static',
      },
      access: {
        create: superAdminOrSupportOrTenantAccess,
        update: superAdminOrSupportOrTenantAccess,
      },
    },
    customMenuField('header'),
    {
      type: 'row',
      fields: [
        {
          name: 'customHomeUrl',
          type: 'text',
          localized: true,
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'searchUrl',
          type: 'text',
          localized: true,
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'favoritesButtonLabel',
          type: 'text',
          localized: true,
          admin: {
            placeholder: 'My stuff',
            description:
              'Leave blank to use the default "My Stuff" label (or locale equivalent)',
          },
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'feedbackButtonLabel',
          type: 'text',
          localized: true,
          admin: {
            placeholder: 'Submit Feedback',
            description:
              'Leave blank to use the default feedback label ("Report" or locale equivalent)',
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
          name: 'feedbackUrl',
          type: 'text',
          access: {
            create: superAdminOrSupportOrTenantAccess,
            update: superAdminOrSupportOrTenantAccess,
          },
        },
        {
          name: 'showFeedbackButton',
          type: 'checkbox',
          label: 'Show feedback button in the header',
          defaultValue: false,
          admin: {
            description:
              'Resource pages have their own setting on the Resource tab.',
          },
          access: {
            create: superAdminOrSupportAccess,
            update: superAdminOrSupportAccess,
          },
        },
      ],
    },
    {
      name: 'safeExit',
      type: 'group',
      access: {
        create: superAdminOrSupportOrTenantAccess,
        update: superAdminOrSupportOrTenantAccess,
      },
      fields: [
        {
          name: 'enabled',
          type: 'checkbox',
          defaultValue: false,
          localized: true,
        },
        ...generateUrlFields(undefined, undefined, true),
        {
          name: 'text',
          type: 'text',
          localized: true,
        },
      ],
    },
  ],
};
