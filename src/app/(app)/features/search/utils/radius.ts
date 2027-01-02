import { searchDistance } from '@/types/areaSearch';

export function normalizeDistanceParam(outgoing: URLSearchParams): void {
  const isArea = Boolean(outgoing.get('region'));
  const miles = searchDistance(outgoing.get('distance'), isArea);
  if (miles) outgoing.set('distance', String(miles));
  else if (isArea || !outgoing.has('distance')) outgoing.delete('distance');
  else outgoing.set('distance', '0');
}
