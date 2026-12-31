'use client';

import { SearchGuideWhenRefining } from '@/app/(app)/shared/components/search/search-guide';

import { hotlinesOf } from '../../v2/v2-contract';
import { emergencyQuestionOf, useV2Search } from '../../v2/use-v2-search';
import { EmergencyLine } from '../emergency-line';
import { EmergencyPhone } from '../emergency-phone';
import { SearchRefineQuestion } from '../search-follow-up';

export function FilterPanelV2Emergency() {
  const { data } = useV2Search();
  return <EmergencyPhone emergencyQ={emergencyQuestionOf(data)} />;
}

export function FilterPanelV2EmergencyChips() {
  const { data } = useV2Search();
  return (
    <EmergencyLine hotlines={hotlinesOf(emergencyQuestionOf(data))} besideBox />
  );
}

export function FilterPanelV2Refine() {
  return (
    <>
      <SearchGuideWhenRefining />
      <SearchRefineQuestion />
    </>
  );
}
