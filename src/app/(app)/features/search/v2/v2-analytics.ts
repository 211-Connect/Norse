import {
  AnalyticsEvent,
  AnalyticsTools,
  trackEvent,
} from '@/app/(app)/shared/lib/analytics';

import { canonicalType, type V2Question } from './v2-contract';

/**
 * Umami events of the v2 search UI. The payloads carry question ids, answer codes and flags only:
 * never the typed query, the typed place or free text (crisis-services directory, privacy rule 8).
 */

export type HotlineSource = 'tenant' | '911' | '988' | 'other';
export type HotlinePlace = 'popup' | 'box' | 'line' | 'card';

/** The dialed digits of a number: "9-8-8" and "(988)" are 988; "1-800-..." is the same as "800-...". */
export function dialDigits(number: string): string {
  const digits = number.replace(/\D/g, '');
  return digits.length === 11 && digits.startsWith('1')
    ? digits.slice(1)
    : digits;
}

/** Whose number it is. The tenant's own list wins, so a tenant that lists 988 is `tenant`. */
export function hotlineSource(
  number: string,
  tenantHotlines?: readonly unknown[] | null,
): HotlineSource {
  const key = dialDigits(number);
  if (
    Array.isArray(tenantHotlines) &&
    tenantHotlines.some((row) => {
      const n = (row as { number?: unknown } | null)?.number;
      return typeof n === 'string' && dialDigits(n) === key;
    })
  ) {
    return 'tenant';
  }
  return key === '911' ? '911' : key === '988' ? '988' : 'other';
}

type QuestionRef = Pick<V2Question, 'id' | 'type'>;

export const questionShownPayload = (q: QuestionRef) => ({
  question_id: q.id,
  type: canonicalType(q.type),
});

/** `answers` are the option codes; none means the question was skipped. */
export const questionAnsweredPayload = (
  q: QuestionRef,
  answers: readonly string[],
) => ({
  question_id: q.id,
  type: canonicalType(q.type),
  answers: answers.join(','),
  skipped: answers.length === 0 ? 'true' : 'false',
});

export const emergencyShownPayload = (
  mode: 'popup' | 'box',
  soft: boolean,
) => ({ mode, soft: soft ? 'true' : 'false' });

export const hotlineClickPayload = (
  number: string,
  place: HotlinePlace,
  tenantHotlines?: readonly unknown[] | null,
) => ({ source: hotlineSource(number, tenantHotlines), place });

export const trackQuestionShown = (q: QuestionRef) =>
  trackEvent(
    AnalyticsEvent.V2QuestionShown,
    AnalyticsTools.Umami,
    questionShownPayload(q),
  );

export const trackQuestionAnswered = (
  q: QuestionRef,
  answers: readonly string[],
) =>
  trackEvent(
    AnalyticsEvent.V2QuestionAnswered,
    AnalyticsTools.Umami,
    questionAnsweredPayload(q, answers),
  );

export const trackEmergencyShown = (mode: 'popup' | 'box', soft: boolean) =>
  trackEvent(
    AnalyticsEvent.V2EmergencyShown,
    AnalyticsTools.Umami,
    emergencyShownPayload(mode, soft),
  );

export const trackHotlineClick = (
  number: string,
  place: HotlinePlace,
  tenantHotlines?: readonly unknown[] | null,
) =>
  trackEvent(
    AnalyticsEvent.V2HotlineClick,
    AnalyticsTools.Umami,
    hotlineClickPayload(number, place, tenantHotlines),
  );
