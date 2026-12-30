import type { RefinementNavFrom } from '@/app/(app)/shared/lib/nav-from/nav-from';

import { LOCATION_STEP } from './guide-rules';

/**
 * The v2 search on screen in this tab, and the search the visitor is about to make from it (ISS-3146,
 * docs/analytics-events.md). Written from effects and event handlers only, so never on the server.
 *
 * - react-query must not call the search on screen again by itself (a component mounting after the answer
 *   went stale): that would record a search nobody made (`isShown`).
 * - The next search names the one on screen as its parent. The nav-from cookie does this for `/search`;
 *   the search guide (`/find`) has no cookie, so the parent is also kept here (`nextNavFor`).
 */

/** The search a v2 search follows, and how (docs/nav-from.md). */
export type V2SearchNav = Pick<
  RefinementNavFrom,
  'searchId' | 'refinementType'
>;

let shown: { key: string; users: number } | undefined;
let carried: string | undefined;
let next: { key: string; nav: V2SearchNav } | undefined;

/** A component shows the search `key`; returns its cleanup. Several components can show the same one. */
export function enterShowing(key: string): () => void {
  carried = undefined;
  if (shown?.key === key) {
    shown.users += 1;
  } else {
    shown = { key, users: 1 };
    if (next && next.key !== key) next = undefined;
  }
  return () => {
    if (shown?.key !== key) return;
    shown.users -= 1;
    if (shown.users > 0) return;
    shown = undefined;
    if (next?.key === key) next = undefined;
  };
}

export function isShown(key: string): boolean {
  return shown?.key === key || carried === key;
}

/**
 * The visitor goes to another page that shows the same search (the guide's "Skip to results"): it stays on
 * screen through the change of page, however old its answer.
 */
export function carryShowing(key: string): void {
  carried = shown?.key === key ? key : undefined;
}

/** The visitor goes from the search on screen (`nav`, when it has a searchId) to the search `key`. */
export function markNextSearch(
  key: string,
  nav: V2SearchNav | undefined,
): void {
  next = nav && { key, nav };
}

export function nextNavFor(key: string): V2SearchNav | undefined {
  return next?.key === key ? next.nav : undefined;
}

/** Whether a change of the URL is an answer to a question: `answered_questions`, else `refine`. */
export function answerRefinementType(
  asked: string | readonly string[] | null | undefined,
  hasAnswers: boolean,
): 'answered_questions' | 'refine' {
  // `asked: null` takes the answers back, to edit the search.
  if (asked === null) return 'refine';
  // The guide's place step is listed with the questions, but it asks nothing about the need.
  if ([asked].flat().at(-1) === LOCATION_STEP) return 'refine';
  return asked || hasAnswers ? 'answered_questions' : 'refine';
}

/** Tests only. */
export function resetShowing(): void {
  shown = undefined;
  carried = undefined;
  next = undefined;
}
