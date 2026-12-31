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
      name: 'showHomePageTour',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
    },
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
      name: 'showSearchAndResourceServiceName',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: superAdminAccess,
        update: superAdminAccess,
      },
    },
    {
      name: 'showSuggestionListTaxonomyBadge',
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
      name: 'showOrganizationLocationBadge',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: superAdminOrSupportOrTenantAccess,
        update: superAdminOrSupportOrTenantAccess,
      },
    },
    {
      name: 'showUseMyLocationButtonOnDesktop',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
    },
    {
      name: 'showPrintButton',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
    },
    {
      name: 'turnResourceCardTaxonomiesIntoLinks',
      type: 'checkbox',
      defaultValue: true,
      access: {
        create: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
    },
    {
      name: 'showFeedbackButtonGlobal',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
    },
    {
      name: 'showFeedbackButtonOnResourcePages',
      type: 'checkbox',
      defaultValue: true,
      access: {
        create: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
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
      name: 'showAgeFilter',
      type: 'checkbox',
      defaultValue: false,
      access: {
        create: superAdminOrSupportOrTenantAccess,
        update: superAdminOrSupportOrTenantAccess,
      },
    },
    {
      name: 'enableExpertView',
      type: 'checkbox',
      label: 'Expert view for logged-in people on computers',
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
      name: 'enableV2Ai',
      type: 'checkbox',
      label: 'v2 AI (classifier, questions, need boost)',
      defaultValue: true,
      admin: {
        condition: (_, siblingData) => siblingData?.enableV2Api === true,
      },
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
    {
      name: 'enableGuides',
      type: 'checkbox',
      label: 'Enable Printable Guides',
      defaultValue: false,
      access: {
        create: superAdminOrSupportAccess,
        update: superAdminOrSupportAccess,
      },
    },
  ],
};
