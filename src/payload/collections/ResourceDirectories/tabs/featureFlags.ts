import { Tab } from 'payload';

import {
  superAdminAccess,
  superAdminOrSupportAccess,
  superAdminOrSupportOrTenantAccess,
} from '../../Users/access/roles';

export const featureFlags: Tab = {
  name: 'featureFlags',
  fields: [
    {
      name: 'requireUserLocation',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: superAdminOrSupportOrTenantAccess,
        update: superAdminOrSupportOrTenantAccess,
      },
    },
    {
      name: 'enableOrganizationSearch',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: superAdminOrSupportOrTenantAccess,
        update: superAdminOrSupportOrTenantAccess,
      },
    },
    {
      name: 'requireAuthenticationForFavorites',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: superAdminOrSupportOrTenantAccess,
        update: superAdminOrSupportOrTenantAccess,
      },
    },
    {
      name: 'enablePrintableDirectories',
      type: 'checkbox',
      label: 'Enable Printable Directories',
      defaultValue: false,
      access: {
        create: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
    },
    {
      name: 'enableV2Api',
      type: 'checkbox',
      label: 'Enable v2 search API',
      defaultValue: false,
      access: {
        create: superAdminAccess,
        update: superAdminAccess,
      },
    },
    {
      name: 'enableLandingPages',
      type: 'checkbox',
      label: 'Enable Landing Pages',
      defaultValue: false,
      access: {
        create: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
    },
  ],
};
