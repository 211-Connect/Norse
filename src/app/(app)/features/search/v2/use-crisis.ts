'use client';

import {
  crisisViewOf,
  crisisWasLeft,
  EMERGENCY_QUESTION_ID,
  emergencyQuestionOf,
} from './v2-contract';
import { useV2Navigate, useV2Search, useV2Url } from './use-v2-search';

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
  const left = crisisWasLeft(emergencyQ, urgency, seen);
  const leave = () =>
    write({
      asked: [...new Set([...asked, emergencyQ?.id ?? EMERGENCY_QUESTION_ID])],
      urgency: null,
    });
  return { view, left, emergencyQ, leave };
}
