'use client';

import { SearchGuideWhenRefining } from '@/app/(app)/shared/components/search/search-guide';

import { emergencyQuestionOf, useV2Search } from '../../v2/use-v2-search';
import { EmergencyPhone } from '../emergency-phone';
import { SearchRefineQuestion } from '../search-follow-up';

export function FilterPanelV2Emergency() {
  const { data } = useV2Search();
  return <EmergencyPhone emergencyQ={emergencyQuestionOf(data)} />;
}

export function FilterPanelV2Refine() {
  return (
    <>
      <SearchGuideWhenRefining />
      <SearchRefineQuestion />
    </>
  );
}
