export type ActionButtonFields = {
  phone?: string | null;
  website?: string | null;
  address?: string | null;
};

const COVERED_FIELD: Record<string, keyof ActionButtonFields> = {
  phone: 'phone',
  website: 'website',
  address: 'address',
};

export function isCoveredByActionButtons(
  componentId: string,
  result: ActionButtonFields,
): boolean {
  const field = COVERED_FIELD[componentId];
  return field !== undefined && Boolean(result[field]);
}
