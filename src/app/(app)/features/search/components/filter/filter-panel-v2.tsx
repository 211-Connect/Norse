'use client';

import { SearchGuideWhenRefining } from '@/app/(app)/shared/components/search/search-guide';

import {
  emergencyQuestionOf,
  hotlinesOf,
  useV2Search,
} from '../../v2/use-v2-search';
import { EmergencyLine } from '../emergency-line';
import { PickedNeedsRow } from '../picked-needs-row';
import { SearchRefineQuestion } from '../search-follow-up';

export function FilterPanelV2Emergency() {
  const { data } = useV2Search();
  return <EmergencyLine hotlines={hotlinesOf(emergencyQuestionOf(data))} />;
}

export function FilterPanelV2Refine() {
  return (
    <>
      <SearchGuideWhenRefining />
      <SearchRefineQuestion />
    </>
  );
}

export function FilterPanelV2Tags() {
  return <PickedNeedsRow className="mt-2 hidden md:flex" />;
}
