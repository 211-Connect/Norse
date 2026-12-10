const HIDDEN_ON_COMPACT_CARD: ReadonlySet<string> = new Set([
  'phone',
  'website',
  'address',
]);

export const isHiddenOnCompactCard = (componentId: string): boolean =>
  HIDDEN_ON_COMPACT_CARD.has(componentId);
