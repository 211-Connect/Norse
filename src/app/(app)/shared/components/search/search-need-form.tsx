'use client';

import { useAtomValue } from 'jotai';
import { useSearchParams } from 'next/navigation';

import { EmergencyLine } from '../../../features/search/components/emergency-line';
import { useTrackV2Search } from '../../../features/search/v2/use-track-v2-search';
import { useV2Navigate } from '../../../features/search/v2/use-v2-search';
import {
  isPickedPlace,
  locationChanges,
  suggestionPickChanges,
} from '../../../features/search/v2/landing';
import {
  searchCoordinatesAtom,
  searchLocationAtom,
  searchRegionAtom,
  searchTermAtom,
} from '../../store/search';
import { useAppConfig } from '../../hooks/use-app-config';
import { NeedBox } from './need-box';
import { needBoxTexts } from './need-texts';
import { useMainSearchLayoutContext } from './main-search-layout/main-search-layout-context';

export function SearchNeedInput({
  inputId,
  onChange: notifyChange,
  busy = false,
}: {
  inputId: string;
  busy?: boolean;
  onChange?: () => void;
}) {
  const searchTerm = useAtomValue(searchTermAtom);
  const searchLocation = useAtomValue(searchLocationAtom);
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const needTexts = needBoxTexts(useAppConfig().search.texts);
  const { setSearch } = useMainSearchLayoutContext();
  const { toResults, isPending } = useV2Navigate();
  const loading = busy || isPending;
  const params = useSearchParams();
  const track = useTrackV2Search();

  const onChange = (value: string) => {
    notifyChange?.();
    setSearch((prev) => ({
      ...prev,
      query: value,
      queryType: 'text',
      organizationId: '',
      href: '',
      target: '',
      searchTerm: value,
      queryLabel: value,
    }));
  };

  return (
    <div className="contents">
      <EmergencyLine />
      <label htmlFor={inputId} className="mb-2 text-2xl font-semibold">
        {needTexts.title}
      </label>
      <NeedBox
        inputId={inputId}
        value={searchTerm}
        onChange={onChange}
        rows={4}
        autoFocus
        busy={loading}
        disabled={loading}
        placeholder={needTexts.placeholder}
        onPick={(option) => {
          void track({ query: option.value, queryType: option.queryType });
          toResults({
            ...(isPickedPlace(searchCoordinates, searchRegion) &&
              locationChanges(searchLocation, searchCoordinates, searchRegion)),
            ...suggestionPickChanges(option, params ?? new URLSearchParams()),
          });
        }}
        testId="search-need-input"
        listClassName="order-last"
      />
    </div>
  );
}
