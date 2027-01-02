import { AppConfig } from '@/types/appConfig';

import { SearchCardComponentId } from './card-component-ids';

export type SearchCardLayoutConfig = NonNullable<
  AppConfig['search']['cardLayout']
>;
export type SearchCardLayoutItem = SearchCardLayoutConfig[number];
export type SearchCardCustomAttributeConfig = NonNullable<
  SearchCardLayoutItem['customAttribute']
>;

export const DEFAULT_SEARCH_CARD_LAYOUT: SearchCardLayoutConfig = [
  { componentId: SearchCardComponentId.BADGES },
  { componentId: SearchCardComponentId.RESOURCE_NAME },
  { componentId: SearchCardComponentId.SERVICE_NAME },
  { componentId: SearchCardComponentId.ADDRESS },
  { componentId: SearchCardComponentId.PHONE },
  { componentId: SearchCardComponentId.WEBSITE },
  { componentId: SearchCardComponentId.DESCRIPTION },
  { componentId: SearchCardComponentId.CATEGORIES },
  { componentId: SearchCardComponentId.SEPARATOR },
  { componentId: SearchCardComponentId.ACTION_BUTTONS },
];

export const DEFAULT_CLOSED_CARD_LAYOUT: SearchCardLayoutConfig = [
  { componentId: SearchCardComponentId.BADGES },
  { componentId: SearchCardComponentId.RESOURCE_NAME },
  { componentId: SearchCardComponentId.SERVICE_NAME },
  { componentId: SearchCardComponentId.DESCRIPTION },
  { componentId: SearchCardComponentId.ELIGIBILITY },
  { componentId: SearchCardComponentId.HOURS },
];

export const CARD_FIELD_ORDER: string[] = [
  ...DEFAULT_CLOSED_CARD_LAYOUT.map(({ componentId }) => componentId),
  SearchCardComponentId.ADDRESS,
  SearchCardComponentId.PHONE,
  SearchCardComponentId.WEBSITE,
  SearchCardComponentId.APPLICATION_PROCESS,
  SearchCardComponentId.CATEGORIES,
];
