const HIDDEN_ON_COMPACT_CARD: ReadonlySet<string> = new Set([
  'phone',
  'website',
]);

export const isHiddenOnCompactCard = (
  componentId: string,
  { virtual }: { virtual?: boolean } = {},
): boolean =>
  HIDDEN_ON_COMPACT_CARD.has(componentId) ||
  (componentId === 'address' && Boolean(virtual));
