'use client';

import {
  crisisViewOf,
  crisisDeclined,
  emergencyQuestionOf,
} from './v2-contract';
import { useV2Navigate, useV2Search, useV2Url } from './use-v2-search';
import { URGENCY } from './v2-codes';

export const crisisDeclineChanges = (urgency: string | null) => ({
  crisis: 'no',
  ...(urgency === URGENCY.dangerNow && { urgency: null }),
});

export function useCrisisView() {
  const { data, isPlaceholderData } = useV2Search();
  const { crisis, params } = useV2Url();
  const emergencyQ = emergencyQuestionOf(data);
  const urgency = params.get('urgency');
  const view = crisisViewOf(emergencyQ, urgency, crisis, isPlaceholderData);
  return { view, emergencyQ, urgency, crisis };
}

export function useCrisis() {
  const { view, emergencyQ, urgency, crisis } = useCrisisView();
  const { write } = useV2Navigate();
  const declined = crisisDeclined(emergencyQ, crisis);
  const leave = () => write(crisisDeclineChanges(urgency), { answered: true });
  return { view, declined, emergencyQ, leave };
}
