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

const SHOWN_WHEN_OPEN: string[] = [
  SearchCardComponentId.ELIGIBILITY,
  SearchCardComponentId.HOURS,
];

export function compactCardParts(setting?: SearchCardLayoutConfig | null) {
  const layout = setting ?? DEFAULT_COMPACT_CARD_LAYOUT;
  const ids = layout.map(({ componentId }) => componentId as string);
  const leftOut = SHOWN_WHEN_OPEN.filter((id) => !ids.includes(id));
  return {
    closed: layout.filter(
      ({ componentId }) =>
        !OPENED_PARTS.includes(componentId) &&
        componentId !== SearchCardComponentId.ACTION_BUTTONS,
    ),
    opened: [...leftOut, ...ids.filter((id) => OPENED_PARTS.includes(id))],
  };
}
