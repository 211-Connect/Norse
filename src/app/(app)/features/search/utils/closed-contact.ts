export function closedContactOf(
  result: { phone?: string | null; website?: string | null },
  isCrisisCard: boolean,
) {
  if (!isCrisisCard) return null;
  if (result.phone) return 'phone';
  return result.website ? 'website' : null;
}
