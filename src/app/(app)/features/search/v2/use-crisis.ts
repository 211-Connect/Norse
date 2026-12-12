'use client';

import {
  crisisViewOf,
  crisisWasLeft,
  EMERGENCY_QUESTION_ID,
  emergencyQuestionOf,
} from './v2-contract';
import { useV2Navigate, useV2Search, useV2Url } from './use-v2-search';

export const crisisDeclineChanges = (
  asked: readonly string[],
  emergencyId: string,
  urgency?: string | null,
) => ({
  asked: [...new Set([...asked, emergencyId])],
  crisis: 'declined',
  ...(urgency === 'U-0' && { urgency: null }),
});

export function useCrisis() {
  const { data, isPlaceholderData } = useV2Search();
  const { asked, foreignUrgency, params } = useV2Url();
  const { write } = useV2Navigate();
  const emergencyQ = emergencyQuestionOf(data);
  const urgency = params.get('urgency');
  const seen = foreignUrgency
    ? asked.filter((id) => id !== emergencyQ?.id)
    : asked;
  const view = crisisViewOf(emergencyQ, urgency, seen, isPlaceholderData);
  const left = crisisWasLeft(emergencyQ, seen);
  const leave = () =>
    write(
      crisisDeclineChanges(
        asked,
        emergencyQ?.id ?? EMERGENCY_QUESTION_ID,
        urgency,
      ),
    );
  return { view, left, emergencyQ, leave };
}
