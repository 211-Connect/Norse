'use client';

import { useAtomValue } from 'jotai';
import { useSearchParams } from 'next/navigation';

import { EmergencyLine } from '../../../features/search/components/emergency-line';
import { useTrackV2Search } from '../../../features/search/v2/use-track-v2-search';
import { useV2Navigate } from '../../../features/search/v2/use-v2-search';
import { suggestionPickChanges } from '../../../features/search/v2/landing';
import { searchTermAtom } from '../../store/search';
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
    <div className="flex flex-col gap-2">
      <EmergencyLine />
      <label htmlFor={inputId} className="text-2xl font-semibold">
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
          toResults(
            suggestionPickChanges(option, params ?? new URLSearchParams()),
          );
        }}
        testId="search-need-input"
      />
    </div>
  );
}
