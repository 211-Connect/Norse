'use client';

import {
  crisisViewOf,
  crisisWasLeft,
  emergencyQuestionOf,
} from './v2-contract';
import { useV2Navigate, useV2Search, useV2Url } from './use-v2-search';

export const crisisDeclineChanges = () => ({ crisis: 'no' });

export function useCrisis() {
  const { data, isPlaceholderData } = useV2Search();
  const { crisis, params } = useV2Url();
  const { write } = useV2Navigate();
  const emergencyQ = emergencyQuestionOf(data);
  const urgency = params.get('urgency');
  const view = crisisViewOf(emergencyQ, urgency, crisis, isPlaceholderData);
  const left = crisisWasLeft(emergencyQ, crisis);
  const leave = () => write(crisisDeclineChanges(), undefined, true);
  return { view, left, emergencyQ, leave };
}
