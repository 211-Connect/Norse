const REFUSED_STATUSES = [400, 401, 403, 404];

export function nullWhenRefused(error: unknown): null {
  const status = (error as { status?: number } | null)?.status;
  if (status && REFUSED_STATUSES.includes(status)) return null;
  throw error;
}
