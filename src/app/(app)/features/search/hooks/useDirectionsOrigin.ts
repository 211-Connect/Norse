import { useAtomValue } from 'jotai';

import { searchCoordinatesAtom } from '@/app/(app)/shared/store/search';

import { useOptionalSearchResults } from '../context/search-results-context';

export function useDirectionsOrigin() {
  const pickedCoords = useAtomValue(searchCoordinatesAtom);
  const typedAddress = useOptionalSearchResults()?.typedAddress;
  return typedAddress?.point ?? pickedCoords;
}
