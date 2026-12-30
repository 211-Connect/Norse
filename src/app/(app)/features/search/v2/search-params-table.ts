import { rootKey } from '../intent/envelope';

type ParamRules = {
  lasts: 'untilNewText' | 'untilNewSearch' | 'betweenSearches';
  forwarded?: true;
  inCall?: true;
  inCallAsText?: true;
  passedThrough?: true;
  answer?: true;
  keptWithSameText?: true;
};

const answer = {
  lasts: 'untilNewText',
  forwarded: true,
  inCall: true,
  inCallAsText: true,
  answer: true,
  keptWithSameText: true,
} as const;

export const SEARCH_PARAMS = {
  query: {
    lasts: 'untilNewSearch',
    forwarded: true,
    inCall: true,
    inCallAsText: true,
  },
  needs: answer,
  not_needed: answer,
  unanswered: answer,
  passed_needs: answer,
  urgency: answer,
  crisis: answer,
  clarify: {
    lasts: 'betweenSearches',
    forwarded: true,
    inCall: true,
    inCallAsText: true,
  },
  location: { lasts: 'betweenSearches', forwarded: true, inCall: true },
  coords: { lasts: 'betweenSearches', forwarded: true, inCall: true },
  distance: { lasts: 'betweenSearches', forwarded: true, inCall: true },
  town: {
    lasts: 'untilNewText',
    forwarded: true,
    inCall: true,
    inCallAsText: true,
    keptWithSameText: true,
  },
  autocorrect: {
    lasts: 'untilNewText',
    forwarded: true,
    inCall: true,
    inCallAsText: true,
    keptWithSameText: true,
  },
  taxonomy: { lasts: 'untilNewSearch', forwarded: true, inCall: true },
  page: { lasts: 'untilNewSearch', forwarded: true, inCall: true },
  sort: { lasts: 'untilNewSearch', forwarded: true, inCall: true },
  limit: { lasts: 'betweenSearches', forwarded: true },
  include_pins: { lasts: 'betweenSearches', forwarded: true },
  tabs: { lasts: 'betweenSearches', forwarded: true },
  need_tab: { lasts: 'untilNewText', forwarded: true },
  relevance_cutoff: {
    lasts: 'untilNewText',
    forwarded: true,
    inCall: true,
    inCallAsText: true,
    keptWithSameText: true,
  },
  asked: { lasts: 'untilNewText', answer: true, keptWithSameText: true },
  query_type: { lasts: 'untilNewText' },
  query_label: { lasts: 'untilNewText' },
  refine: { lasts: 'untilNewSearch' },
  filters: { lasts: 'untilNewSearch' },
  age: { lasts: 'untilNewSearch', passedThrough: true },
  organization_id: { lasts: 'untilNewSearch', passedThrough: true },
  organization_name: {
    lasts: 'untilNewText',
    passedThrough: true,
    keptWithSameText: true,
  },
  geo_type: { lasts: 'betweenSearches', passedThrough: true },
  region: { lasts: 'betweenSearches', passedThrough: true },
  radius_match: { lasts: 'betweenSearches', passedThrough: true },
  unlocated: { lasts: 'betweenSearches', passedThrough: true },
} as const satisfies Record<string, ParamRules>;

type Key = keyof typeof SEARCH_PARAMS;

type KeysWhere<Rules> = {
  [K in Key]: (typeof SEARCH_PARAMS)[K] extends Rules ? K : never;
}[Key];

const entries = Object.entries(SEARCH_PARAMS) as [Key, ParamRules][];

const keysWhere = <Rules extends Partial<ParamRules>>(
  matches: (rules: ParamRules) => unknown,
) =>
  entries
    .filter(([, rules]) => matches(rules))
    .map(([key]) => key) as KeysWhere<Rules>[];

export const V2_FORWARD = keysWhere<{ forwarded: true }>((r) => r.forwarded);
export const CALL_KEYS = keysWhere<{ inCall: true }>((r) => r.inCall);
export const TEXT_KEYS: readonly string[] = keysWhere((r) => r.inCallAsText);
export const V2_PASSTHROUGH_KEYS = keysWhere<{ passedThrough: true }>(
  (r) => r.passedThrough,
);
export const PER_QUERY = keysWhere((r) => r.lasts === 'untilNewText');
export const ANSWER_KEYS = keysWhere<{ answer: true }>((r) => r.answer);
export const KEPT_WITH_TEXT = keysWhere((r) => r.keptWithSameText);

export function newSearchChanges<Changes extends Record<string, unknown>>(
  current: Pick<URLSearchParams, 'keys'>,
  changes: Changes,
) {
  const dropped: Record<string, null> & { asked: null } = { asked: null };
  for (const key of current.keys()) {
    const rules: ParamRules | undefined = SEARCH_PARAMS[rootKey(key) as Key];
    if (rules && rules.lasts !== 'betweenSearches') dropped[key] = null;
  }
  return { ...dropped, ...changes };
}
