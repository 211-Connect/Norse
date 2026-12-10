import { ComponentType } from 'react';

import { AppConfig } from '@/types/appConfig';
import { Resource } from '@/types/resource';

import { ResourceComponentId } from '../types/component-ids';
import { CustomAttributeConfig } from '../types/layout-config';
import {
  AccessibilityComponent,
  AlertComponent,
  AddressComponent,
  ApplicationProcessComponent,
  AttributionComponent,
  BadgesComponent,
  CategoriesComponent,
  CategoriesPlainComponent,
  ContactsComponent,
  CustomAttributeComponent,
  DescriptionComponent,
  EligibilityComponent,
  EmailComponent,
  FacetsComponent,
  FeesComponent,
  GetDirectionsComponent,
  HoursComponent,
  InterpretationServicesComponent,
  LanguagesComponent,
  LastAssuredComponent,
  LocationNameComponent,
  LocationNameSubtitleComponent,
  MapComponent,
  OrganizationAlternateNameComponent,
  OrganizationAlternateNameSubtitleComponent,
  OrganizationComponent,
  PhoneNumbersComponent,
  QualityComponent,
  RequiredDocumentsComponent,
  ResourceNameComponent,
  SeparatorComponent,
  ServiceAreaComponent,
  ServiceNameComponent,
  TransportationComponent,
  WebsiteComponent,
  getCustomAttributeProps,
  getFacets,
} from './resource-components';
import { OrganizationUrlComponent } from './resource-components/organization-url';

export interface ResourceComponentProps {
  resource: Resource;
  customAttribute?: CustomAttributeConfig | null;
}

export const componentRegistry: Record<
  ResourceComponentId,
  ComponentType<ResourceComponentProps>
> = {
  [ResourceComponentId.BADGES]: BadgesComponent,
  [ResourceComponentId.RESOURCE_NAME]: ResourceNameComponent,
  [ResourceComponentId.SERVICE_NAME]: ServiceNameComponent,
  [ResourceComponentId.LOCATION_NAME]: LocationNameComponent,
  [ResourceComponentId.LOCATION_NAME_SUBTITLE]: LocationNameSubtitleComponent,
  [ResourceComponentId.ORGANIZATION_ALTERNATE_NAME]:
    OrganizationAlternateNameComponent,
  [ResourceComponentId.ORGANIZATION_ALTERNATE_NAME_SUBTITLE]:
    OrganizationAlternateNameSubtitleComponent,
  [ResourceComponentId.ADDRESS]: AddressComponent,
  [ResourceComponentId.TRANSPORTATION]: TransportationComponent,
  [ResourceComponentId.ACCESSIBILITY]: AccessibilityComponent,
  [ResourceComponentId.ELIGIBILITY]: EligibilityComponent,
  [ResourceComponentId.REQUIRED_DOCUMENTS]: RequiredDocumentsComponent,
  [ResourceComponentId.HOURS]: HoursComponent,
  [ResourceComponentId.CONTACTS]: ContactsComponent,
  [ResourceComponentId.PHONE_NUMBERS]: PhoneNumbersComponent,
  [ResourceComponentId.QUALITY]: QualityComponent,
  [ResourceComponentId.WEBSITE]: WebsiteComponent,
  [ResourceComponentId.ORGANIZATION_URL]: OrganizationUrlComponent,
  [ResourceComponentId.EMAIL]: EmailComponent,
  [ResourceComponentId.LANGUAGES]: LanguagesComponent,
  [ResourceComponentId.INTERPRETATION_SERVICES]:
    InterpretationServicesComponent,
  [ResourceComponentId.APPLICATION_PROCESS]: ApplicationProcessComponent,
  [ResourceComponentId.FEES]: FeesComponent,
  [ResourceComponentId.SERVICE_AREA]: ServiceAreaComponent,
  [ResourceComponentId.DESCRIPTION]: DescriptionComponent,
  [ResourceComponentId.CATEGORIES]: CategoriesComponent,
  [ResourceComponentId.CATEGORIES_PLAIN]: CategoriesPlainComponent,
  [ResourceComponentId.LAST_ASSURED]: LastAssuredComponent,
  [ResourceComponentId.ATTRIBUTION]: AttributionComponent,
  [ResourceComponentId.MAP]: MapComponent,
  [ResourceComponentId.GET_DIRECTIONS]: GetDirectionsComponent,
  [ResourceComponentId.ORGANIZATION]: OrganizationComponent,
  [ResourceComponentId.ORGANIZATION_NAME]: ({ resource }) => (
    <OrganizationComponent
      resource={resource}
      showAlternateName={false}
      showDescription={false}
    />
  ),
  [ResourceComponentId.ORGANIZATION_NAME_AND_ALTERNATE_NAME]: ({
    resource,
  }) => <OrganizationComponent resource={resource} showDescription={false} />,
  [ResourceComponentId.ORGANIZATION_NAME_AND_DESCRIPTION]: ({ resource }) => (
    <OrganizationComponent resource={resource} showAlternateName={false} />
  ),
  [ResourceComponentId.FACETS]: FacetsComponent,
  [ResourceComponentId.SEPARATOR]: SeparatorComponent,
  [ResourceComponentId.CUSTOM_ATTRIBUTE]: CustomAttributeComponent,
  [ResourceComponentId.ALERT]: AlertComponent,
};

export function getResourceComponentById(
  componentId: ResourceComponentId | string,
): ComponentType<ResourceComponentProps> | undefined {
  const component = componentRegistry[componentId];
  if (!component) {
    console.warn(`Component with ID "${componentId}" not found in registry.`);
  }

  return component;
}

export function shouldComponentRender(
  componentId: ResourceComponentId | string,
  resource: Resource,
  appConfig: AppConfig,
  customAttribute: CustomAttributeConfig | null,
): boolean {
  switch (componentId) {
    case ResourceComponentId.SEPARATOR:
      return true;
    case ResourceComponentId.BADGES:
      return true;
    case ResourceComponentId.RESOURCE_NAME:
      return Boolean(resource.name);
    case ResourceComponentId.SERVICE_NAME:
      return Boolean(resource.serviceName);
    case ResourceComponentId.LOCATION_NAME:
      return Boolean(resource.locationName);
    case ResourceComponentId.LOCATION_NAME_SUBTITLE:
      return Boolean(resource.locationName);
    case ResourceComponentId.ORGANIZATION_ALTERNATE_NAME:
    case ResourceComponentId.ORGANIZATION_ALTERNATE_NAME_SUBTITLE:
      return Boolean(resource.organizationAlternateName);
    case ResourceComponentId.ADDRESS:
      return Boolean(resource.address);
    case ResourceComponentId.TRANSPORTATION:
      return Boolean(resource.transportation);
    case ResourceComponentId.ACCESSIBILITY:
      return Boolean(resource.accessibility);
    case ResourceComponentId.ELIGIBILITY:
      return Boolean(resource.eligibilities);
    case ResourceComponentId.REQUIRED_DOCUMENTS:
      return Boolean(resource.requiredDocuments?.length);
    case ResourceComponentId.HOURS:
      return Boolean(resource.hours);
    case ResourceComponentId.CONTACTS:
      return Boolean(resource.contacts?.length);
    case ResourceComponentId.PHONE_NUMBERS:
      return Boolean(resource.phoneNumbers?.length);
    case ResourceComponentId.QUALITY:
      return Boolean(resource.linkQualityUrls?.length);
    case ResourceComponentId.WEBSITE:
      return Boolean(resource.website);
    case ResourceComponentId.ORGANIZATION_URL:
      return Boolean(
        resource.organizationUrl &&
        resource.organizationUrl !== resource.website,
      );
    case ResourceComponentId.EMAIL:
      return Boolean(resource.email);
    case ResourceComponentId.LANGUAGES:
      return Boolean(resource.languages?.length);
    case ResourceComponentId.INTERPRETATION_SERVICES:
      return Boolean(resource.interpretationServices);
    case ResourceComponentId.APPLICATION_PROCESS:
      return Boolean(resource.applicationProcess);
    case ResourceComponentId.FEES:
      return Boolean(resource.fees);
    case ResourceComponentId.SERVICE_AREA:
      return Boolean(
        resource.serviceAreaDescription || resource.serviceAreaName,
      );
    case ResourceComponentId.DESCRIPTION:
      return Boolean(resource.description);
    case ResourceComponentId.LAST_ASSURED:
      return Boolean(resource.lastAssuredOn);
    case ResourceComponentId.ATTRIBUTION:
      return Boolean(resource.attribution);
    case ResourceComponentId.CATEGORIES:
    case ResourceComponentId.CATEGORIES_PLAIN:
      return Boolean(resource.categories?.length);
    case ResourceComponentId.MAP:
      return Boolean(
        (resource.location &&
          resource.location.coordinates &&
          resource.location.coordinates.length === 2) ||
        (resource.serviceArea && resource.serviceArea.coordinates),
      );
    case ResourceComponentId.GET_DIRECTIONS:
      return Boolean(
        resource.location &&
        resource.location.coordinates &&
        resource.location.coordinates.length === 2,
      );
    case ResourceComponentId.FACETS: {
      if (!resource.facets || !resource.facets.length) {
        return false;
      }
      const facets = getFacets(resource, appConfig.search.facets);

      return Boolean(facets);
    }
    case ResourceComponentId.ORGANIZATION_NAME:
    case ResourceComponentId.ORGANIZATION_NAME_AND_ALTERNATE_NAME:
      return Boolean(resource.organizationName);
    case ResourceComponentId.ORGANIZATION:
    case ResourceComponentId.ORGANIZATION_NAME_AND_DESCRIPTION:
      return Boolean(
        resource.organizationName || resource.organizationDescription,
      );
    case ResourceComponentId.CUSTOM_ATTRIBUTE: {
      const shouldRender = getCustomAttributeProps({
        resource,
        customAttribute,
      });

      return Boolean(shouldRender);
    }
    case ResourceComponentId.ALERT:
      return Boolean(resource.alert);
    default:
      return true;
  }
}
