import type { ViewMode } from '@/app/(app)/shared/utils/view-mode';
import { isFlatAnswer, legacyBodyOf } from './v2-flat-answer';
import { normalizeSearchId } from '@/app/(app)/shared/lib/nav-from/nav-from';

export type V2Parameter = 'needs' | 'not_needed' | 'passed_needs' | 'urgency';

export type V2Option = {
  label: string;
  parameter: V2Parameter;
  value: string;

  description?: string | null;

  results_count?: number | null;

  preselected?: boolean;

  secondary?: boolean;

  urgency?: 'U-1';
};

export type V2Hotline = { label: string; number: string };

export type V2QuestionType = 'emergency' | 'urgency' | 'need';

export type V2LegacyQuestionType = 'confirm_urgency' | 'find_need' | 'narrow';

export type V2Placement = 'popup' | 'before_results' | 'with_results';

export type V2Style = 'standard' | 'subtle';

export type V2QuestionKind =
  | 'emergency'
  | 'urgency_ask'
  | 'urgency_confirm'
  | 'start'
  | 'spread'
  | 'no_match'
  | 'area'
  | 'broaden';

export type V2Question = {
  id: string;
  kind?: V2QuestionKind;
  about?: string | null;
  type: V2QuestionType | V2LegacyQuestionType;

  placement?: V2Placement;

  importance?: 'critical' | 'high' | 'medium' | 'low';
  value?: number;
  priority?: number;
  uncertainty?: number;
  reason?: string;
  step?: number;
  stem: string;

  options: V2Option[];
  multi_select: boolean;
  allow_other: boolean;
  none_of_these: boolean;

  hotlines?: V2Hotline[];
};

export type V2Hit = {
  _id: string;
  _source?: Record<string, unknown>;

  matched_needs?: string[];
  group_key?: string;
  folded?: true;
  group_size?: number;
  group_total?: number;
  sort?: (number | string)[] | null;
  crisis_pin?: true;
  distance_miles?: number;
};

export type V2Facet = {
  key: string;
  name: { en: string; locale: string };
  values: { en: string; locale: string; doc_count: number }[];
};

export type V2Region = {
  id: string;
  type?: string;
  name: string;
  state?: string;
};

export type V2ResolvedLocation = {
  regions: V2Region[];
  radius_match: 'located' | 'serving';
  unlocated: 'none' | 'virtual' | 'all';
};

export type V2LocationRegion = {
  id: string;
  name: string;
  state?: string;
  centroid?: { lat: number; lng: number };
};

export type V2LocationUsed = {
  source: 'query' | 'request' | 'none';
  region?: V2LocationRegion;
  matched_text?: string;
  town_lookup_failed?: true;
};

export type V2LocationNote = {
  type: 'offer';
  reason?: 'weak_match' | 'several_places';
  options: { region: V2LocationRegion; matched_text?: string }[];
};

export type V2ResponsePin = {
  id: string;
  lat: number;
  lng: number;
  name: string | null;
  service_at_location_id?: string | null;
  group_key?: string;
  needs: string[];
};

export type V2NeedTabResponse = {
  key: string;
  count: number | null;
  areas: string[];
  ids: string[];
  default: boolean;
  facets?: V2Response['facets'];
  hits?: V2Hit[];
};

export type V2Notice = {
  code: string;
  text: string;
  organization_name?: string;
  words?: string;
};

export type V2Response = {
  pins?: V2ResponsePin[];
  location_used?: V2LocationUsed;
  location_note?: V2LocationNote;
  corrected_query?: string;
  facets?: V2Facet[] | Record<string, never>;

  resolved_location?: V2ResolvedLocation;
  search: {
    hits: { total?: { value: number } | number; hits: V2Hit[] };
  };
  need_tabs?: V2NeedTabResponse[];
  need_tabs_failed?: true;
  /** Switch-day shape: the name of every need code in the answer. */
  need_names?: Record<string, string>;
  relevance_cutoff?: 'on' | 'loose';
  notices?: V2Notice[];

  crisis_more?: V2Hit[];
  weak_match?: boolean;
  nearby?: 'some' | 'none';
  grouped_by?: 'service' | 'location';
  intent: {
    query: string | null;
    needs: {
      value: string;
      state: 'use' | 'ask';
      source: 'caller' | 'inferred';
      confidence?: number;
    }[];
    urgency: { value: string; source: string; state: string };
  };
  clarification: {
    rules_version: string;
    questions: V2Question[];
  };
  model_version: string | null;
  rules_version: string;
  /**
   * Not in Norse-API's body: its `x-search-id` header, added by Norse when it reads the answer
   * (`withSearchId`). Result clicks, page changes and refinements name this search (docs/nav-from.md).
   */
  searchId?: string;
  /**
   * Set by Norse on an answer fetched for nobody (a prefetch, a lookup): no `search` event stands behind
   * it, so a visitor who then sees it makes the search again as their own (`v2SearchQueryOptions`).
   */
  background?: true;
};

/** `body` with the searchId from Norse-API's `x-search-id` header, when it is a valid one. */
export function withSearchId(
  body: V2Response,
  header: string | null | undefined,
): V2Response {
  const searchId = normalizeSearchId(header);
  return searchId ? { ...body, searchId } : body;
}

export const totalOf = (response: V2Response) => {
  const total = response.search.hits.total;
  return typeof total === 'number' ? total : (total?.value ?? 0);
};

export const canonicalType = (
  type: V2Question['type'] | undefined,
): V2QuestionType =>
  type === 'emergency'
    ? 'emergency'
    : type === 'urgency' || type === 'confirm_urgency'
      ? 'urgency'
      : 'need';

type PlacementInput = Pick<V2Question, 'type'> &
  Partial<Pick<V2Question, 'placement' | 'importance'>>;

export function placementOf(q: PlacementInput): V2Placement {
  if (q.placement) return q.placement;
  if (q.importance === 'critical') return 'popup';
  if (q.importance === 'high') return 'before_results';
  return 'with_results';
}

export function styleOfQuestion(q: PlacementInput): V2Style {
  return placementOf(q) === 'with_results' ? 'subtle' : 'standard';
}

export const isLegacyQuestion = (q: Pick<V2Question, 'placement'>) =>
  q.placement === undefined;

export type QuestionStyle = 'emergency' | V2Style;

export const styleOf = (q: PlacementInput): QuestionStyle =>
  canonicalType(q.type) === 'emergency' ? 'emergency' : styleOfQuestion(q);

export const isUrgentQuestion = (q: Pick<V2Question, 'type'>) =>
  canonicalType(q.type) !== 'need';

export const goesAboveResults = (q: PlacementInput, inCrisis: boolean) =>
  canonicalType(q.type) === 'emergency' ||
  (!inCrisis && placementOf(q) === 'before_results');

export const startsClosed = (
  q: PlacementInput,
  inCrisis: boolean,
  view: ViewMode,
) => view === 'expert' && !inCrisis && canonicalType(q.type) !== 'emergency';

export type QuestionSlot = 'above' | 'side';

export const questionSlotOf = (
  wide: boolean | undefined,
  crisisCard: boolean,
): QuestionSlot | undefined => {
  if (crisisCard || wide) return 'above';
  return wide === false ? 'side' : undefined;
};

export const isSoftEmergency = (q?: PlacementInput) =>
  Boolean(q) && placementOf(q!) !== 'popup';

export const NO_MATCH_ID = 'no_match';

export const isWeakMatch = (response?: V2Response) =>
  response?.weak_match === true;

export const noMatchQuestionOf = (response?: V2Response) =>
  response?.clarification.questions.find((q) => q.id === NO_MATCH_ID);

export type CrisisView = 'high' | 'medium' | 'none';

export type CrisisAnswer = 'yes' | 'no' | 'unanswered';

const CRISIS_ANSWERS = new Set<string>(['yes', 'no', 'unanswered']);

export function crisisAnswerOf(
  params: Pick<URLSearchParams, 'get'>,
): CrisisAnswer | null {
  const raw = params.get('crisis');
  if (raw === 'declined') return 'no';
  if (raw && CRISIS_ANSWERS.has(raw)) return raw as CrisisAnswer;
  return params.get('urgency') === 'U-0' ? 'yes' : null;
}

export function crisisViewOf(
  q: (Pick<V2Question, 'id'> & PlacementInput) | undefined,
  urgency: string | null | undefined,
  crisis: CrisisAnswer | null,
  stale = false,
): CrisisView {
  if (crisis === 'yes') return 'high';
  if (crisis) return 'none';
  if (!q) return 'none';
  if (urgency && urgency !== 'U-X') return 'none';
  if (!isSoftEmergency(q)) return 'high';
  return stale ? 'none' : 'medium';
}

export const emptyShowsCrisisLines = (
  view: CrisisView,
  resultCount: number,
  failed: boolean,
  crisis: CrisisAnswer | null = null,
  weak = false,
): boolean => {
  const leftWithNoMatch = weak && (crisis === 'no' || crisis === 'unanswered');
  return (view === 'medium' || leftWithNoMatch) && resultCount === 0 && !failed;
};

export const MAX_CRISIS_PINS = 3;

export function crisisPinsOf(
  hits: readonly Pick<V2Hit, '_id' | '_source' | 'crisis_pin' | 'folded'>[],
): string[] {
  const ids: string[] = [];
  for (const hit of hits) {
    if (hit.folded) continue;
    if (hit.crisis_pin !== true || ids.length >= MAX_CRISIS_PINS) break;
    ids.push(hit._id);
  }
  return ids;
}

export const crisisWasLeft = (
  q: Pick<V2Question, 'id'> | undefined,
  crisis: CrisisAnswer | null,
) => Boolean(q) && (crisis === 'no' || crisis === 'unanswered');

export function orderCrisisResults<T extends { _id: string }>(
  results: readonly T[],
  crisisIds: readonly string[],
  mode: 'high' | 'left' | 'none',
): T[] {
  if (mode !== 'high' || crisisIds.length === 0) return [...results];
  const crisis = results.filter((r) => crisisIds.includes(r._id));
  const rest = results.filter((r) => !crisisIds.includes(r._id));
  return [...crisis, ...rest];
}

export const isUrgencyAnswered = (urgency?: string | null) =>
  Boolean(urgency) && urgency !== 'U-0' && urgency !== 'U-X';

const FOLLOW_UP_JOIN = '. ';

export const isV2Body = (body: unknown): body is V2Response => {
  const b = body as Partial<V2Response> | null | undefined;
  return (
    isFlatAnswer(body) ||
    (Array.isArray(b?.search?.hits?.hits) &&
      Array.isArray(b?.clarification?.questions))
  );
};

export const v2ViewOf = (body: V2Response): V2Response =>
  isFlatAnswer(body) ? legacyBodyOf(body) : body;

export const questionKey = (q: {
  kind: string;
  about?: string | null;
}): string => (q.about ? `${q.kind}:${q.about}` : q.kind);

const withQuestionKeys = (body: V2Response): V2Response => {
  const questions = body.clarification.questions;
  if (!questions.some((q) => q.kind)) return body;
  return {
    ...body,
    clarification: {
      ...body.clarification,
      questions: questions.map((q) =>
        q.kind
          ? { ...q, id: questionKey({ kind: q.kind, about: q.about }) }
          : q,
      ),
    },
  };
};

export const v2BodyOf = (body: unknown): V2Response | null =>
  isV2Body(body) ? withQuestionKeys(readNeedTabs(v2ViewOf(body))) : null;

export const emergencyQuestionOf = (response?: V2Response) =>
  response?.clarification.questions.find(
    (q) => canonicalType(q.type) === 'emergency',
  );

export function crisisOnlyOf(
  response: V2Response | undefined,
): V2Response | undefined {
  const emergency = emergencyQuestionOf(response);
  if (!response || !emergency) return undefined;
  const { intent, clarification, model_version, rules_version } = response;
  return {
    search: { hits: { total: 0, hits: [] } },
    intent,
    clarification: { ...clarification, questions: [emergency] },
    model_version,
    rules_version,
  };
}

const MAX_HOTLINES = 4;

export function hotlinesOf(q?: Pick<V2Question, 'hotlines'>): V2Hotline[] {
  const raw: unknown = q?.hotlines;
  const kept: V2Hotline[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const { label, number } = (item ?? {}) as Record<string, unknown>;
      if (typeof label !== 'string' || typeof number !== 'string') continue;
      if (label.trim() && number.trim()) {
        kept.push({ label: label.trim(), number: number.trim() });
      }
      if (kept.length === MAX_HOTLINES) break;
    }
  }
  return kept;
}

export const needCovers = (pick: string, code: string) =>
  code === pick || code.startsWith(`${pick}-`) || pick.startsWith(`${code}-`);

export type NeedsGroup = 'all' | 'some' | 'none';

export function groupByMatchedNeeds(
  hits: readonly { matched_needs?: readonly string[] }[],
  selectedNeeds: readonly string[],
): (NeedsGroup | null)[] {
  const selected = new Set(selectedNeeds);
  return hits.map((hit) => {
    if (selected.size === 0 || !hit.matched_needs) return null;
    const matched = new Set(
      [...selected].filter((pick) =>
        hit.matched_needs!.some((code) => needCovers(pick, code)),
      ),
    );
    if (matched.size === 0) return 'none';
    return matched.size === selected.size ? 'all' : 'some';
  });
}

export const topNeedOf = (code: string) =>
  code.split('-').slice(0, 2).join('-');

export const ALL_RESULTS_TAB = 'all_results';
export const ALL_NEEDS_TAB = 'all_needs';

export type NeedTab = {
  key: string;
  label: string;
  count: number | null;
  default?: true;
};

type MatchedHit = { matched_needs?: readonly string[] };

export function inNeedTab(
  hit: MatchedHit,
  picked: readonly string[],
  key: string,
): boolean {
  if (key === ALL_RESULTS_TAB) return true;
  if (key === ALL_NEEDS_TAB)
    return groupByMatchedNeeds([hit], picked)[0] === 'all';
  const pickedHere = picked.filter((code) => topNeedOf(code) === key);
  return (hit.matched_needs ?? []).some((code) =>
    pickedHere.some((pick) => needCovers(pick, code)),
  );
}

export function tabScopeOf(
  ids: readonly string[],
  isVisible: (id: string) => boolean,
): { count: number; rankOf: ReadonlyMap<string, number> } {
  const visible = ids.filter(isVisible);
  return {
    count: visible.length,
    rankOf: new Map(visible.map((id, i) => [id, i + 1])),
  };
}

type NeedTabText = {
  all: string;
  every: string;
};

const DEFAULT_TAB_TEXT: NeedTabText = {
  all: 'All results',
  every: 'All needs',
};

const needAreaName = (
  area: string,
  confirmed: readonly string[],
  labels: ReadonlyMap<string, string>,
) =>
  [area, ...confirmed.filter((c) => topNeedOf(c) === area)]
    .map((c) => labels.get(c))
    .find(Boolean);

export function needTabsFromApi(
  apiTabs: readonly V2NeedTabResponse[] | undefined,
  confirmed: readonly string[],
  labels: ReadonlyMap<string, string>,
  text: NeedTabText = DEFAULT_TAB_TEXT,
): NeedTab[] {
  if (!apiTabs || apiTabs.length < 2 || apiTabs[0].key !== ALL_RESULTS_TAB)
    return [];
  return apiTabs.flatMap((tab) => {
    const { key } = tab;
    const { count } = tab;
    const opens = tab.default ? { default: true as const } : {};
    if (key === ALL_RESULTS_TAB)
      return [{ key, label: text.all, count, ...opens }];
    if (key === ALL_NEEDS_TAB)
      return [{ key, label: text.every, count, ...opens }];
    const name = needAreaName(tab.key, confirmed, labels);
    return name ? [{ key, label: name, count, ...opens }] : [];
  });
}

export const apiTabHitsOf = (
  apiTabs: readonly V2NeedTabResponse[] | undefined,
  key: string,
): V2Hit[] | null =>
  key === ALL_RESULTS_TAB
    ? null
    : (apiTabs?.find((t) => t.key === key)?.hits ?? null);

function hitsByIds(
  byId: ReadonlyMap<string, V2Hit>,
  ids: readonly string[],
): V2Hit[] {
  const groups = new Set<string>();
  return ids.flatMap((id) => {
    const held = byId.get(id);
    if (!held) return [];
    const { folded: _folded, ...hit } = held;
    const key = hit.group_key;
    if (!key) return [hit];
    const follows = groups.has(key);
    groups.add(key);
    return [follows ? { ...hit, folded: true as const } : hit];
  });
}

export const facetsOfTab = (data: V2Response, tab: string | null) =>
  data.need_tabs?.find((entry) => entry.key === tab)?.facets ?? data.facets;

export function readNeedTabs(body: V2Response): V2Response {
  if (!body.need_tabs) return body;
  const byId = new Map(body.search.hits.hits.map((hit) => [hit._id, hit]));
  const needTabs = body.need_tabs.map((tab) => ({
    ...tab,
    hits: hitsByIds(byId, tab.ids),
  }));
  const main = needTabs.find((tab) => tab.key === ALL_RESULTS_TAB);
  return {
    ...body,
    need_tabs: needTabs,
    ...(main && {
      search: {
        ...body.search,
        hits: { ...body.search.hits, hits: main.hits },
      },
    }),
  };
}

export function needTabsOf(
  hits: readonly MatchedHit[],
  confirmed: readonly string[],
  labels: ReadonlyMap<string, string>,
  text: NeedTabText = DEFAULT_TAB_TEXT,
  allCount: number = hits.length,
): NeedTab[] {
  const areas = [...new Set(confirmed.map(topNeedOf))];
  if (areas.length < 1 || !hits.some((h) => Array.isArray(h.matched_needs))) {
    return [];
  }
  const count = (key: string) =>
    hits.filter((hit) => inNeedTab(hit, confirmed, key)).length;
  const everyCount = areas.length > 1 ? count(ALL_NEEDS_TAB) : 0;
  const nameOf = (area: string) => needAreaName(area, confirmed, labels);
  return [
    { key: ALL_RESULTS_TAB, label: text.all, count: allCount },
    ...(everyCount > 0
      ? [
          {
            key: ALL_NEEDS_TAB,
            label: text.every,
            count: everyCount,
          },
        ]
      : []),
    ...areas.flatMap((area) => {
      const name = nameOf(area);
      const n = count(area);
      return name && n > 0 ? [{ key: area, label: name, count: n }] : [];
    }),
  ];
}

export function resolveNeedTab(
  tabs: readonly NeedTab[],
  key: string | null,
  fallback: string = ALL_RESULTS_TAB,
): string {
  const offered = (wanted: string) => tabs.some((t) => t.key === wanted);
  if (key && offered(key)) return key;
  return offered(fallback) ? fallback : ALL_RESULTS_TAB;
}

const ALL_NEEDS_MIN = 10;
const ALL_NEEDS_TOP_RANK = 5;

export function defaultNeedTabOf(
  hits: readonly MatchedHit[],
  confirmed: readonly string[],
  apiTabs?: readonly V2NeedTabResponse[],
): string {
  if (apiTabs?.some((t) => t.default && t.key === ALL_RESULTS_TAB)) {
    return ALL_RESULTS_TAB;
  }
  const areas = [...new Set(confirmed.map(topNeedOf))];
  if (areas.length === 1) {
    return confirmed.some((code) => code.split('-').length > 2)
      ? areas[0]
      : ALL_RESULTS_TAB;
  }
  if (areas.length < 2) return ALL_RESULTS_TAB;
  const matchesAll = hits.map((hit) =>
    inNeedTab(hit, confirmed, ALL_NEEDS_TAB),
  );
  const topRank = matchesAll.indexOf(true) + 1;
  return matchesAll.filter(Boolean).length > ALL_NEEDS_MIN &&
    topRank <= ALL_NEEDS_TOP_RANK
    ? ALL_NEEDS_TAB
    : ALL_RESULTS_TAB;
}

const PER_QUERY = [
  'need_tab',
  'urgency',
  'crisis',
  'needs',
  'not_needed',
  'unanswered',
  'passed_needs',
  'asked',
  'town',
  'autocorrect',
  'query_type',
  'query_label',
  'relevance_cutoff',
  'organization_name',
] as const;

export type V2Changes = Record<string, string | string[] | null>;

export function nextV2Params(
  current: Pick<URLSearchParams, 'get' | 'toString'>,
  changes: V2Changes,
): URLSearchParams {
  const next = new URLSearchParams(current.toString());
  const text = (value: V2Changes[string]) =>
    Array.isArray(value) ? value.join(',') : value;
  if ('query' in changes) {
    const before = (current.get('query') ?? '').trim();
    const after = (text(changes.query) ?? '').trim();
    if (before !== after) {
      for (const key of PER_QUERY) if (!(key in changes)) next.delete(key);
    }
  }
  for (const [key, value] of Object.entries(changes)) {
    const v = text(value);
    if (v === null || v === '') next.delete(key);
    else next.set(key, v);
  }
  next.delete('page');
  next.delete('card');
  return next;
}

const ANSWER_KEYS = [
  'urgency',
  'crisis',
  'needs',
  'not_needed',
  'unanswered',
  'passed_needs',
  'asked',
] as const;

const KEPT_WITH_TEXT = [
  ...ANSWER_KEYS,
  'town',
  'autocorrect',
  'relevance_cutoff',
  'organization_name',
] as const;

export function withKeptAnswers(
  url: string,
  current: Pick<URLSearchParams, 'get'> | null,
): string {
  if (!current) return url;
  const [path, query = ''] = url.split('?');
  const built = new URLSearchParams(query);
  const text = (params: Pick<URLSearchParams, 'get'>) =>
    (params.get('query') ?? '').trim();
  if (!text(current) || text(current) !== text(built)) return url;
  for (const key of KEPT_WITH_TEXT) {
    const value = current.get(key);
    if (value && !built.has(key)) built.set(key, value);
  }
  return `${path}?${built.toString()}`;
}

export function pickedNeedChips(
  needs: readonly string[],
  labels: ReadonlyMap<string, string>,
): { code: string; label: string }[] {
  return needs.flatMap((code) => {
    const label = labels.get(code);
    return label ? [{ code, label }] : [];
  });
}

export const needsNoMatchText = (
  needs: readonly string[],
  labels: ReadonlyMap<string, string>,
): string => {
  const names = pickedNeedChips(needs, labels).map((chip) => chip.label);
  return names.length > 0 ? `for ${names.join(' or ')}` : 'for your answers';
};

export const withoutNeed = (
  needs: readonly string[],
  code: string,
): V2Changes => ({ needs: needs.filter((n) => n !== code) });

export type TrailAnswer = { value: string; label: string };

export type TrailEntry = {
  query: string;
  params: string;
  answers?: TrailAnswer[];
};

export function dropNeedFromTrail(
  trail: readonly TrailEntry[],
  code: string,
): TrailEntry[] {
  return trail.map((entry) => {
    const params = new URLSearchParams(entry.params);
    const kept = (params.get('needs') ?? '')
      .split(',')
      .filter((need) => need && need !== code);
    if (kept.length > 0) params.set('needs', kept.join(','));
    else params.delete('needs');
    return {
      ...entry,
      params: params.toString(),
      ...(entry.answers && {
        answers: entry.answers.filter((answer) => answer.value !== code),
      }),
    };
  });
}

export const pushTrail = (
  trail: readonly TrailEntry[],
  entry: TrailEntry,
): TrailEntry[] => [...trail, entry];

export function answersOf(
  question: V2Question,
  picked: readonly string[],
  how: AnswerHow,
): TrailAnswer[] {
  const chosen = question.options
    .filter((option) => picked.includes(option.value))
    .map(({ value, label }) => ({ value, label }));
  if (chosen.length > 0 || how !== 'none') return chosen;
  return [{ value: '', label: 'None of these' }];
}

export function clearAnswersParams(
  current: Pick<URLSearchParams, 'toString'>,
): URLSearchParams {
  const next = new URLSearchParams(current.toString());
  for (const key of [...ANSWER_KEYS, 'need_tab', 'page', 'card']) {
    next.delete(key);
  }
  return next;
}

export function backParams(
  trail: readonly TrailEntry[],
  query: string,
  current: Pick<URLSearchParams, 'get' | 'toString'>,
): { params: URLSearchParams; rest: TrailEntry[] } | null {
  const hasAnswer = ANSWER_KEYS.some(
    (key) => key !== 'asked' && current.get(key),
  );
  if (!hasAnswer) return null;
  const same = trail.filter((entry) => entry.query === query);
  const at = same.map((entry) => Boolean(entry.answers)).lastIndexOf(true);
  if (at < 0) return null;
  const before = new URLSearchParams(same[at].params);
  if (before.get('crisis') !== current.get('crisis')) return null;
  const params = new URLSearchParams(current.toString());
  for (const key of ANSWER_KEYS) {
    params.delete(key);
    const value = before.get(key);
    if (value !== null) params.set(key, value);
  }
  params.delete('page');
  params.delete('card');
  return { params, rest: same.slice(0, at) };
}

export type NeedMarks = {
  needs: string[];
  notNeeded: string[];
  unanswered: string[];
};

export type AnswerHow = 'skip' | 'none';

const TIER1_LIST_IDS = new Set(['start', 'spread', NO_MATCH_ID]);

export const isTier1ListQuestion = (q: Pick<V2Question, 'id'>) =>
  TIER1_LIST_IDS.has(q.id);

const GUESSED_AREA_ID = /^area:(N-[A-Z]{3})$/;

export const guessedAreaOf = (
  q: Pick<V2Question, 'id' | 'kind' | 'about'>,
): string | undefined =>
  q.kind
    ? q.kind === 'area'
      ? (q.about ?? undefined)
      : undefined
    : GUESSED_AREA_ID.exec(q.id)?.[1];

const sameCodes = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((code, i) => code === b[i]);

function markChanges(before: NeedMarks, after: NeedMarks): V2Changes {
  const changes: V2Changes = {};
  if (!sameCodes(before.needs, after.needs)) changes.needs = after.needs;
  if (!sameCodes(before.notNeeded, after.notNeeded)) {
    changes.not_needed = after.notNeeded;
    changes.passed_needs = null;
  }
  if (!sameCodes(before.unanswered, after.unanswered)) {
    changes.unanswered = after.unanswered;
  }
  return changes;
}

const EMERGENCY_URGENCY = new Set(['U-1', 'U-2']);

function emergencyChanges(
  picked: readonly string[],
  options: readonly V2Option[],
): V2Changes {
  if (picked.includes('U-0')) return { crisis: 'yes' };
  const urgency = options.find(
    (o) => o.parameter === 'urgency' && picked.includes(o.value),
  )?.value;
  if (!urgency) return { crisis: 'unanswered' };
  return EMERGENCY_URGENCY.has(urgency)
    ? { crisis: 'no', urgency }
    : { urgency };
}

export function answerChanges(
  question: V2Question,
  picked: readonly string[],
  state: NeedMarks,
  how: AnswerHow = 'skip',
): V2Changes {
  if (canonicalType(question.type) === 'emergency') {
    return emergencyChanges(picked, question.options);
  }
  const chosen = question.options.filter((o) => picked.includes(o.value));
  const changes: V2Changes = {};
  const needs = new Set(state.needs);
  const notNeeded = new Set(state.notNeeded);
  const unanswered = new Set(state.unanswered);
  const move = (to: Set<string>, code: string) => {
    for (const set of [needs, notNeeded, unanswered]) set.delete(code);
    to.add(code);
  };
  const needOptions = question.options.filter((o) => o.parameter === 'needs');
  const pickedNeeds = chosen.filter((o) => o.parameter === 'needs');
  for (const option of chosen) {
    if (option.parameter === 'needs') {
      move(needs, option.value);
      if (option.urgency) changes.urgency = option.urgency;
    }
    if (
      option.parameter === 'not_needed' ||
      option.parameter === 'passed_needs'
    )
      move(notNeeded, option.value);
    if (option.parameter === 'urgency') changes.urgency = option.value;
  }
  const isNoMatch = question.id === NO_MATCH_ID;
  const declineAll = how === 'none';
  for (const option of needOptions) {
    if (picked.includes(option.value)) continue;
    if (isNoMatch && pickedNeeds.length) continue;
    if (declineAll || pickedNeeds.length || option.preselected) {
      move(notNeeded, option.value);
    } else if (!notNeeded.has(option.value) && !needs.has(option.value)) {
      move(unanswered, option.value);
    }
  }
  const area = guessedAreaOf(question);
  if (declineAll && area && !needs.has(area)) move(notNeeded, area);

  const hasUrgency = question.options.some((o) => o.parameter === 'urgency');
  if (hasUrgency && !('urgency' in changes) && chosen.length === 0) {
    changes.urgency = 'U-X';
  }
  const marks = {
    needs: [...needs],
    notNeeded: [...notNeeded],
    unanswered: [...unanswered],
  };
  return { ...markChanges(state, marks), ...changes };
}

export const answeredNeedQuestionOf = (
  response: V2Response | undefined,
  picked: readonly string[],
) =>
  response?.clarification.questions.find((q) =>
    q.options.some((o) => o.parameter === 'needs' && picked.includes(o.value)),
  );

export function otherChanges(
  question: V2Question | undefined,
  currentQuery: string | null,
  text: string,
  state: NeedMarks,
): V2Changes {
  const keep: V2Changes = {
    query: [currentQuery?.trim(), text.trim()]
      .filter(Boolean)
      .join(FOLLOW_UP_JOIN),
    query_label: null,
    needs: [...state.needs],
    not_needed: [...state.notNeeded],
    unanswered: [...state.unanswered],
    passed_needs: null,
  };
  const cleared: V2Changes = { crisis: null, urgency: null };
  if (!question || question.id === NO_MATCH_ID) return { ...keep, ...cleared };
  const optionCodes = new Set(
    question.options.filter((o) => o.parameter === 'needs').map((o) => o.value),
  );
  const open = [...optionCodes].filter(
    (c) => !state.needs.includes(c) && !state.notNeeded.includes(c),
  );
  return {
    ...keep,
    unanswered: [...new Set([...state.unanswered, ...open])],
    ...cleared,
  };
}

export const EMERGENCY_QUESTION_ID = 'emergency';

export function followUpSafety(
  seen: {
    crisis: string | null;
    urgency: string | null;
    foreignUrgency?: boolean;
  },
  newTextAsksDanger: boolean,
): Pick<V2Changes, 'crisis' | 'urgency'> {
  const { crisis, urgency } = seen;
  const sawPopup =
    !seen.foreignUrgency && (Boolean(urgency) || Boolean(crisis));
  const asksAgain = newTextAsksDanger && crisis !== 'yes';
  if (asksAgain || !sawPopup) return { crisis: null, urgency: null };
  return { crisis, urgency };
}

export async function newTextAsksDanger(
  text: string,
  search: (callString: string) => Promise<V2Response>,
): Promise<boolean> {
  try {
    const answer = await search(
      new URLSearchParams({ query: text }).toString(),
    );
    return Boolean(emergencyQuestionOf(answer));
  } catch {
    return true;
  }
}

export const REFINE_PLACEMENTS: readonly V2Placement[] = ['with_results'];

const isEmergencyQuestion = (q: Pick<V2Question, 'type'>) =>
  canonicalType(q.type) === 'emergency';

export const refineQuestionOf = (
  response: V2Response | undefined,
  skippedId?: string,
): V2Question | undefined =>
  skippedQuestionOf(response, skippedId) ??
  unansweredHighNeedOf(response) ??
  response?.clarification.questions.find(
    (q) =>
      !isEmergencyQuestion(q) && REFINE_PLACEMENTS.includes(placementOf(q)),
  );

const skippedQuestionOf = (
  response: V2Response | undefined,
  id: string | undefined,
) =>
  response?.clarification.questions.find(
    (q) => q.id === id && !isEmergencyQuestion(q),
  );

const unansweredHighNeedOf = (response: V2Response | undefined) =>
  response?.clarification.questions.find(
    (q) =>
      canonicalType(q.type) === 'need' && placementOf(q) === 'before_results',
  );

export const GUIDE_PLACEMENTS: readonly V2Placement[] = [
  'popup',
  'before_results',
];

export const GUIDE_LIMIT = 3;

export function guideQuestionOf(
  response: V2Response | undefined,
  answered: number,
): V2Question | undefined {
  const full = answered >= GUIDE_LIMIT;
  return response?.clarification.questions.find(
    (q) =>
      !isEmergencyQuestion(q) &&
      GUIDE_PLACEMENTS.includes(placementOf(q)) &&
      (!full || q.id === NO_MATCH_ID),
  );
}

export const nothingFitsOf = (
  question: V2Question | undefined,
  needs: readonly string[],
  notNeeded: readonly string[],
) => !question && needs.length === 0 && notNeeded.length > 0;

export const withoutNX = (needs: string | null) => {
  const kept = (needs ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter((v) => v && v !== 'N-X');
  return kept.length ? kept.join(',') : null;
};

const LEGACY_ALSO_FIT_STEM = 'Do any of these also fit?';
export const ALSO_FIT_ONE = 'Does this also fit?';

export function cardWording(
  q: Pick<V2Question, 'stem' | 'multi_select' | 'options'>,
): {
  text: string;
  multi: boolean;
} {
  const single = q.options.filter((o) => o.parameter === 'needs').length === 1;
  if (!single) return { text: q.stem, multi: q.multi_select };
  return {
    text: q.stem === LEGACY_ALSO_FIT_STEM ? ALSO_FIT_ONE : q.stem,
    multi: false,
  };
}

export function facetsToFilters(
  facets: V2Response['facets'],
  active: Record<string, string[]> = {},
):
  | Record<
      string,
      {
        name: string;
        buckets: { key: string; display: string; doc_count: number }[];
      }
    >
  | undefined {
  if (!Array.isArray(facets)) return undefined;
  const out: Record<
    string,
    {
      name: string;
      buckets: { key: string; display: string; doc_count: number }[];
    }
  > = {};
  for (const facet of facets) {
    if (
      !facet?.key ||
      !Array.isArray(facet.values) ||
      facet.values.length === 0
    )
      continue;
    out[facet.key] = {
      name: facet.name?.locale || facet.name?.en || facet.key,
      buckets: facet.values.map((v) => ({
        key: v.en,
        display: v.locale || v.en,
        doc_count: v.doc_count,
      })),
    };
  }

  for (const [key, values] of Object.entries(active)) {
    if (!Object.hasOwn(out, key)) continue;
    const group = out[key];
    for (const value of values) {
      if (!group.buckets.some((b) => b.key === value)) {
        group.buckets.push({ key: value, display: value, doc_count: 0 });
      }
    }
  }
  return out;
}

export function activeFiltersOf(
  params: Pick<URLSearchParams, 'entries'>,
): Record<string, string[]> {
  const values = new Map<string, Set<string>>();
  for (const [key, value] of v2FilterPairs(params)) {
    const name = /^filters\[([^\]]+)\]/.exec(key)?.[1];
    if (!name) continue;
    values.set(name, (values.get(name) ?? new Set()).add(value));
  }
  return Object.fromEntries(
    [...values].map(([name, picked]) => [name, [...picked]]),
  );
}

export const V2_PASSTHROUGH_KEYS = [
  'age',
  'organization_id',
  'organization_name',
  'geo_type',
  'region',
  'radius_match',
  'unlocated',
] as const;

export const FILTER_KEY = /^filters\[[^[\]]{1,64}\](\[\d{0,3}\])?$/;
const MAX_FILTER_PAIRS = 60;

export function v2FilterPairs(
  params: Pick<URLSearchParams, 'entries'>,
): [string, string][] {
  const filters: [string, string][] = [];
  const other: [string, string][] = [];
  for (const [key, value] of params.entries()) {
    if (!value.trim()) continue;
    if (FILTER_KEY.test(key)) filters.push([key, value]);
    else if ((V2_PASSTHROUGH_KEYS as readonly string[]).includes(key))
      other.push([key, value]);
  }
  filters.sort(([a, av], [b, bv]) =>
    a === b ? av.localeCompare(bv) : a.localeCompare(b),
  );
  return [...other, ...filters.slice(0, MAX_FILTER_PAIRS)];
}

const PIN_VISIBLE_SHARE = 0.15;

export const pinsToTop = (
  box: { top: number; bottom: number },
  pinTop: number,
) => box.bottom - pinTop < (box.bottom - box.top) * PIN_VISIBLE_SHARE;

export const OPTION_LIMIT = 4;
export const NO_MATCH_OPTION_LIMIT = 3;
export const BLOCKING_OPTION_LIMIT = 3;

export const isNoneOption = (o: Pick<V2Option, 'label' | 'value'>) =>
  /^none( of (these|the above))?$/i.test(o.label.trim()) ||
  /^(none|none_of_these|no_match)$/i.test(o.value);

type FoldableOption = Pick<V2Option, 'label' | 'value'> &
  Partial<Pick<V2Option, 'secondary' | 'preselected'>>;

const FOLDED_URGENCY_VALUE = 'U-3';

const isFolded = (o: FoldableOption) =>
  Boolean(o.secondary) || o.value === FOLDED_URGENCY_VALUE;

export function visibleOptions<T extends FoldableOption>(
  q: Partial<Pick<V2Question, 'id' | 'placement'>>,
  options: T[],
  showAll: boolean,
  explicitLimit?: number,
): { shown: T[]; hidden: number } {
  const limit =
    explicitLimit ??
    (q.id === NO_MATCH_ID ? NO_MATCH_OPTION_LIMIT : OPTION_LIMIT);
  const real = isLegacyQuestion(q)
    ? options.filter((o) => !isNoneOption(o))
    : options;
  if (showAll) return { shown: real, hidden: 0 };
  const confident = real.some(isFolded)
    ? real.filter((o) => !isFolded(o) || o.preselected)
    : null;
  const shown = confident
    ? explicitLimit === undefined
      ? confident
      : confident.filter((o, i) => i < limit || o.preselected)
    : real.slice(0, limit);
  return { shown, hidden: real.length - shown.length };
}

export const countTone = (
  count: number | null | undefined,
): 'none' | 'zero' | 'some' =>
  typeof count !== 'number' || !Number.isFinite(count)
    ? 'none'
    : count === 0
      ? 'zero'
      : 'some';

export const optionDescription = (
  option: Pick<V2Option, 'description'>,
): string | undefined => option.description?.trim() || undefined;

const URGENCY_TAGS: Record<string, string> = {
  'U-1': 'Needed today',
  'U-2': 'Deadline coming',
  'U-3': 'Not urgent',
  'U-4': 'Planning ahead',
};

export const urgencyTagOf = (
  urgency: string | null | undefined,
): string | undefined => URGENCY_TAGS[urgency ?? ''];
