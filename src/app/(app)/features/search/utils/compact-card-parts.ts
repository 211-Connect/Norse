import { SearchCardComponentId } from '../types/card-component-ids';
import {
  DEFAULT_COMPACT_CARD_LAYOUT,
  SearchCardLayoutConfig,
} from '../types/card-layout-config';

const OPENED_PARTS: string[] = [
  SearchCardComponentId.ADDRESS,
  SearchCardComponentId.PHONE,
  SearchCardComponentId.WEBSITE,
  SearchCardComponentId.APPLICATION_PROCESS,
  SearchCardComponentId.CATEGORIES,
];

export function compactCardParts(setting?: SearchCardLayoutConfig | null) {
  const layout = setting ?? DEFAULT_COMPACT_CARD_LAYOUT;
  return {
    closed: layout.filter(
      ({ componentId }) =>
        !OPENED_PARTS.includes(componentId) &&
        componentId !== SearchCardComponentId.ACTION_BUTTONS,
    ),
    opened: layout
      .map(({ componentId }) => componentId as string)
      .filter((componentId) => OPENED_PARTS.includes(componentId)),
  };
}
