import { SearchCardComponentId } from '../types/card-component-ids';
import {
  CARD_FIELD_ORDER,
  DEFAULT_CLOSED_CARD_LAYOUT,
  SearchCardLayoutConfig,
} from '../types/card-layout-config';

export function compactCardParts(setting?: SearchCardLayoutConfig | null) {
  const closed = (setting ?? DEFAULT_CLOSED_CARD_LAYOUT).filter(
    ({ componentId }) => componentId !== SearchCardComponentId.ACTION_BUTTONS,
  );
  const shown = closed.map(({ componentId }) => componentId as string);
  return {
    closed,
    opened: CARD_FIELD_ORDER.filter((id) => !shown.includes(id)),
  };
}
