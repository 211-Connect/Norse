import { ComponentType } from 'react';

import { ResultType } from '@/app/(app)/shared/store/results';
import { AppConfig } from '@/types/appConfig';
import { getBadgesForResource } from '@/utils/getBadgesForResource';

import { SeparatorComponent } from '../../resource/components/resource-components';
import { SearchCardComponentId } from '../types/card-component-ids';
import { ApplicationProcessComponent } from './search-card-components/application-process';
import { AlertComponent } from './search-card-components/alert';
import { EligibilityComponent } from './search-card-components/eligibility';
import {
  ActionButtonsComponent,
  AddressComponent,
  BadgesComponent,
  CategoriesComponent,
  CustomAttributeComponent,
  DescriptionComponent,
  HoursComponent,
  LocationNameComponent,
  LocationNameSubtitleComponent,
  OrganizationAlternateNameComponent,
  OrganizationAlternateNameSubtitleComponent,
  PhoneComponent,
  ResourceNameComponent,
  SearchCardComponentProps,
  ServiceNameComponent,
  WebsiteComponent,
} from './search-card-components';
import { AttributionComponent } from './search-card-components/attribution';

export const searchCardComponentRegistry: Record<
  SearchCardComponentId,
  ComponentType<SearchCardComponentProps>
> = {
  [SearchCardComponentId.ATTRIBUTION]: AttributionComponent,
  [SearchCardComponentId.BADGES]: BadgesComponent,
  [SearchCardComponentId.RESOURCE_NAME]: ResourceNameComponent,
  [SearchCardComponentId.SERVICE_NAME]: ServiceNameComponent,
  [SearchCardComponentId.ELIGIBILITY]: EligibilityComponent,
  [SearchCardComponentId.APPLICATION_PROCESS]: ApplicationProcessComponent,
  [SearchCardComponentId.HOURS]: HoursComponent,
  [SearchCardComponentId.LOCATION_NAME]: LocationNameComponent,
  [SearchCardComponentId.LOCATION_NAME_SUBTITLE]: LocationNameSubtitleComponent,
  [SearchCardComponentId.ORGANIZATION_ALTERNATE_NAME]:
    OrganizationAlternateNameComponent,
  [SearchCardComponentId.ORGANIZATION_ALTERNATE_NAME_SUBTITLE]:
    OrganizationAlternateNameSubtitleComponent,
  [SearchCardComponentId.ADDRESS]: AddressComponent,
  [SearchCardComponentId.PHONE]: PhoneComponent,
  [SearchCardComponentId.WEBSITE]: WebsiteComponent,
  [SearchCardComponentId.DESCRIPTION]: DescriptionComponent,
  [SearchCardComponentId.CATEGORIES]: CategoriesComponent,
  [SearchCardComponentId.ACTION_BUTTONS]: ActionButtonsComponent,
  [SearchCardComponentId.SEPARATOR]: SeparatorComponent,
  [SearchCardComponentId.CUSTOM_ATTRIBUTE]: CustomAttributeComponent,
  [SearchCardComponentId.ALERT]: AlertComponent,
};

export function getSearchCardComponentById(
  componentId: SearchCardComponentId | string,
): ComponentType<SearchCardComponentProps> | undefined {
  const component = searchCardComponentRegistry[componentId];
  if (!component) {
    console.warn(
      `Search card component with ID "${componentId}" not found in registry.`,
    );
  }

  return component;
}

export function isPinned(result: ResultType, appConfig: AppConfig): boolean {
  return (
    result.priority === 1 && appConfig.search.pinnedResourcesMode !== 'ignore'
  );
}

export function shouldSearchCardComponentRender(
  componentId: SearchCardComponentId | string,
  result: ResultType,
  appConfig: AppConfig,
  options?: { compact?: boolean; hasActionButtons?: boolean },
): boolean {
  switch (componentId) {
    case SearchCardComponentId.SEPARATOR:
      return true;
    case SearchCardComponentId.BADGES: {
      const badges = getBadgesForResource(
        appConfig.badges,
        result.facets,
        result.taxonomies,
      );
      const showPriority = !options?.compact && isPinned(result, appConfig);
      const showComponent = badges.length > 0 || showPriority;

      return showComponent;
    }
    case SearchCardComponentId.ADDRESS:
      return true; // Component handles unavailable addresses
    case SearchCardComponentId.ATTRIBUTION:
      return Boolean(result.attribution);
    case SearchCardComponentId.RESOURCE_NAME:
      return Boolean(result.name);
    case SearchCardComponentId.SERVICE_NAME:
      return (
        appConfig.featureFlags.showSearchAndResourceServiceName &&
        Boolean(result.serviceName)
      );
    case SearchCardComponentId.ELIGIBILITY:
      return Boolean(result.eligibility);
    case SearchCardComponentId.APPLICATION_PROCESS:
      return Boolean(result.applicationProcess);
    case SearchCardComponentId.HOURS:
      return Boolean(result.hours);
    case SearchCardComponentId.LOCATION_NAME:
      return Boolean(result.locationName);
    case SearchCardComponentId.LOCATION_NAME_SUBTITLE:
      return Boolean(result.locationName);
    case SearchCardComponentId.ORGANIZATION_ALTERNATE_NAME:
    case SearchCardComponentId.ORGANIZATION_ALTERNATE_NAME_SUBTITLE:
      return Boolean(result.organizationAlternateName);
    case SearchCardComponentId.PHONE:
      return Boolean(result.phone);
    case SearchCardComponentId.WEBSITE:
      return (
        Boolean(result.website) &&
        !(options?.compact && options?.hasActionButtons)
      );
    case SearchCardComponentId.DESCRIPTION:
      return Boolean(result.summary || result.description);
    case SearchCardComponentId.CATEGORIES:
      return Boolean(result.taxonomies && result.taxonomies.length > 0);
    case SearchCardComponentId.ACTION_BUTTONS:
      return true;
    case SearchCardComponentId.CUSTOM_ATTRIBUTE:
      return true; // Component itself handles its own rendering
    case SearchCardComponentId.ALERT:
      return Boolean(result.alert);
    default:
      return true;
  }
}
