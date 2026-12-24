'use client';

import {
  crisisViewOf,
  crisisWasLeft,
  emergencyQuestionOf,
  isDangerAsked,
} from './v2-contract';
import { useV2Navigate, useV2Search, useV2Url } from './use-v2-search';

export const crisisDeclineChanges = (urgency: string | null) => ({
  crisis: 'no',
  ...(urgency === 'U-0' && { urgency: null }),
});

export function useCrisis() {
  const { data, isPlaceholderData } = useV2Search();
  const { crisis, params } = useV2Url();
  const { write } = useV2Navigate();
  const emergencyQ = emergencyQuestionOf(data);
  const urgency = params.get('urgency');
  const view = crisisViewOf(emergencyQ, urgency, crisis, isPlaceholderData);
  const left = crisisWasLeft(emergencyQ, crisis);
  const asked = isDangerAsked(view, crisis);
  const leave = () => write(crisisDeclineChanges(urgency), undefined, true);
  return { view, asked, left, emergencyQ, leave };
}
