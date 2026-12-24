'use client';

import { useAtomValue } from 'jotai';

import { EmergencyLine } from '../../../features/search/components/emergency-line';
import { useTrackV2Search } from '../../../features/search/v2/use-track-v2-search';
import { useV2Navigate } from '../../../features/search/v2/use-v2-search';
import { suggestionPickChanges } from '../../../features/search/v2/landing';
import { organizationIdAfterText, searchTermAtom } from '../../store/search';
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
  const track = useTrackV2Search();

  const onChange = (value: string, pickedId?: string) => {
    notifyChange?.();
    setSearch((prev) => ({
      ...prev,
      query: value,
      queryType: 'text',
      organizationId: organizationIdAfterText(prev, value, pickedId),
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
          toResults(suggestionPickChanges(option));
        }}
        testId="search-need-input"
      />
    </div>
  );
}
