'use client';

import { SearchGuideWhenRefining } from '@/app/(app)/shared/components/search/search-guide';

import {
  emergencyQuestionOf,
  hotlinesOf,
  useV2Search,
} from '../../v2/use-v2-search';
import { AnsweredQuestion } from '../answered-question';
import { EmergencyLine } from '../emergency-line';
import { SearchRefineQuestion } from '../search-follow-up';

export function FilterPanelV2Emergency() {
  const { data } = useV2Search();
  return <EmergencyLine hotlines={hotlinesOf(emergencyQuestionOf(data))} />;
}

export function FilterPanelV2Refine() {
  return (
    <>
      <SearchGuideWhenRefining />
      <AnsweredQuestion />
      <SearchRefineQuestion />
    </>
  );
}
