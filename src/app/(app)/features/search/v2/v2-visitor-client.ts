import type { RefinementType } from '@/app/(app)/shared/lib/nav-from/nav-from';
import {
  analyticsRequestContextOf,
  setAnalyticsContextRequestHeaders,
} from '@/lib/analytics-context/context';

import { UNSTATED, type Slot } from '../intent/slot';
import { refinementTypeOf } from '../utils/refinementType';
import { v2QueryText } from '../utils/v2-query-text';

const ANSWER_KEYS = [
  'needs',
  'not_needed',
  'passed_needs',
  'unanswered',
  'urgency',
  'crisis',
  'asked',
];

const LIST_SHAPE_KEYS = ['include_pins', 'tabs'];

const subjectOf = (params: URLSearchParams) =>
  JSON.stringify([v2QueryText(params), params.get('taxonomy')]);

let shown: { callString: string; searchId: string } | undefined;

export function rememberShownSearch(
  callString: string,
  searchId: string | undefined,
): void {
  shown = searchId ? { callString, searchId } : undefined;
}

const slotOf = (value: string | null): Slot<string> =>
  value === null ? UNSTATED : { stated: true, value };

const reachOf = (params: URLSearchParams) => ({
  distance: slotOf(params.get('distance')),
  region: slotOf(params.get('region')),
  location: slotOf(params.get('location')),
});

export function v2RefinementOf(
  before: string,
  after: string,
): RefinementType | undefined {
  const from = new URLSearchParams(before);
  const to = new URLSearchParams(after);
  if (subjectOf(from) !== subjectOf(to)) return undefined;
  const changed = [...new Set([...from.keys(), ...to.keys()])].filter(
    (key) =>
      !LIST_SHAPE_KEYS.includes(key) &&
      from.getAll(key).join() !== to.getAll(key).join(),
  );
  if (changed.length === 0) return undefined;
  if (
    changed.includes('page') &&
    changed.every((key) => key === 'page' || key === 'need_tab')
  ) {
    return 'next_page';
  }
  if (changed.some((key) => ANSWER_KEYS.includes(key))) {
    return 'answered_questions';
  }
  if (changed.includes('location') || changed.includes('coords')) {
    return 'refine';
  }
  return refinementTypeOf(reachOf(from), reachOf(to));
}

export function v2VisitorRequestHeaders(callString: string): Headers {
  const headers = new Headers();
  const page = typeof window === 'undefined' ? undefined : window.location;
  setAnalyticsContextRequestHeaders(
    headers,
    analyticsRequestContextOf({
      search: page?.search ?? '',
      referer: null,
      host: page?.host ?? '',
    }),
  );
  const refinement = shown && v2RefinementOf(shown.callString, callString);
  if (shown && refinement) {
    headers.set('x-parent-request-id', shown.searchId);
    headers.set('x-refinement-type', refinement);
  }
  return headers;
}
