'use client';

import {
  hashKey,
  keepPreviousData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useReportResultsLoading } from './results-loading';
import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { atomWithStorage, createJSONStorage } from 'jotai/utils';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from 'react';

import { useTranslation } from 'react-i18next';

import { historyFromOverlay } from '@/app/(app)/shared/lib/overlay-history';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import {
  searchNavHeaders,
  type RefinementType,
} from '@/app/(app)/shared/lib/nav-from/nav-from';

import {
  searchCoordinatesAtom,
  searchDistanceAtom,
  searchLocationAtom,
  searchRegionAtom,
} from '@/app/(app)/shared/store/search';

import { useOptionalSearchResults } from '../context/search-results-context';
import { useMarkRefinement } from '../hooks/useNavFrom';
import { addChosenDistance } from '../utils/area-settings';
import { v2QueryText } from '../utils/v2-query-text';
import { resultsBlockedWithoutPlace } from './guide-rules';
import { resultsUrlFor } from './landing';
import {
  isForeignUrgency,
  markUrgency,
  subscribeUrgencyMarks,
} from './urgency-marks';
import { V2_PAGE_FRESH_MS } from './loaded-pages';
import { isPartialAnswer } from './v2-answer-blocks';
import {
  answerRefinementType,
  carryShowing,
  enterShowing,
  isShown,
  markNextSearch,
  nextNavFor,
  type V2SearchNav,
} from './v2-showing';
import {
  v2ApiPath,
  V2_SEARCH_ID_HEADER,
  V2_VISITOR_SEARCH_HEADER,
} from './v2-request';
import { browserMayChangeSearch, v2PageCall } from './v2-server-plan';
import { seededResult } from './v2-seed-result';
import { needLabelsOf } from './v2-results';
import { seedMatches, seedSeenAt, v2CallString, type V2Seed } from './v2-seed';

import {
  activeFiltersOf,
  facetsOfTab,
  facetsToFilters,
  v2BodyOf,
  newTextAsksDanger,
  answerChanges,
  answeredNeedQuestionOf,
  crisisAnswerOf,
  crisisOnlyOf,
  nextV2Params,
  answersOf,
  backParams,
  clearAnswersParams,
  dropNeedFromTrail,
  pushTrail,
  withoutNX,
  type AnswerHow,
  type TrailAnswer,
  type TrailEntry,
  type V2Changes,
  type V2Question,
  type V2Response,
  withSearchId,
} from './v2-contract';

import { listOf as list, useStableList } from './stable-list';

export * from './v2-contract';
export { v2CallString };

export function useV2Url() {
  const raw = useSearchParams()!;
  const query = v2QueryText(raw);
  const foreignUrgency = useSyncExternalStore(
    subscribeUrgencyMarks,
    () => isForeignUrgency(query, raw.get('urgency')),
    () => false,
  );
  const chosenDistance = useAtomValue(searchDistanceAtom);
  const params = useMemo(() => {
    const own = new URLSearchParams(raw.toString());
    if (foreignUrgency) {
      own.delete('urgency');
      own.delete('crisis');
    }
    addChosenDistance(own, chosenDistance);
    return own.toString() === raw.toString() ? raw : own;
  }, [raw, foreignUrgency, chosenDistance]);
  const needsParam = withoutNX(params.get('needs'));
  const needs = useStableList(needsParam);
  return {
    params,
    foreignUrgency,
    query,
    needs,
    notNeeded: [
      ...new Set([
        ...list(params.get('not_needed')),
        ...list(params.get('passed_needs')),
      ]),
    ],
    unanswered: list(params.get('unanswered')),
    crisis: crisisAnswerOf(params),
    urgency: params.get('urgency') ?? undefined,
    refine: params.get('refine') === '1',
    asked: list(params.get('asked')),
  };
}

export class V2StatusError extends Error {
  constructor(readonly status: number) {
    super(`v2 search ${status}`);
  }
}

const NOT_RETRIED = new Set([403, 429]);

export function shouldRetryV2(failures: number, error: Error): boolean {
  if (error instanceof V2StatusError && NOT_RETRIED.has(error.status)) {
    return false;
  }
  return failures < V2_QUERY_RETRIES;
}

/**
 * `visitor`: the visitor sees these results, so Norse-API records a `search` event for the call
 * (docs/analytics-events.md). Leave it off for calls nobody sees: prefetches, the crisis check, lookups.
 */
export type V2FetchOptions = {
  visitor?: boolean;
  /** The search this one follows and how (docs/nav-from.md); sent only with `visitor`. */
  nav?: V2SearchNav;
};

export async function fetchV2(
  tenantId: string | undefined,
  callString: string,
  limit: number | undefined,
  locale: string | undefined,
  signal?: AbortSignal,
  options: V2FetchOptions = {},
): Promise<V2Response> {
  const res = await fetch(v2ApiPath(tenantId, callString, limit, locale), {
    signal,
    ...(options.visitor && {
      headers: {
        [V2_VISITOR_SEARCH_HEADER]: 'visitor',
        ...searchNavHeaders(options.nav?.searchId, options.nav?.refinementType),
      },
    }),
  });
  if (!res.ok) throw new V2StatusError(res.status);
  const body = v2BodyOf(await res.json());
  if (!body) throw new Error('v2 search: unusable body');
  return options.visitor
    ? withSearchId(body, res.headers.get(V2_SEARCH_ID_HEADER))
    : { ...body, background: true };
}

export function useDangerTextCheck() {
  const { tenantId } = useAppConfig();
  const locale = useV2Locale();
  return (text: string) =>
    newTextAsksDanger(text, (callString) =>
      fetchV2(tenantId, callString, 1, locale),
    );
}

export const V2_QUERY_RETRIES = 1;

type KeptAnswer = { state: { data?: V2Response; dataUpdatedAt: number } };

const freshMsOf = ({ state }: KeptAnswer) =>
  isPartialAnswer(state.data) ? 0 : V2_PAGE_FRESH_MS;

const asksOnMount = ({ state }: KeptAnswer) =>
  !isPartialAnswer(state.data) ||
  Date.now() - state.dataUpdatedAt >= V2_PAGE_FRESH_MS;

export function v2SearchQueryOptions(input: {
  tenantId: string | undefined;
  locale: string | undefined;
  callString: string;
  limit: number | undefined;
  enabled: boolean;
  /** The visitor sees these results (`V2FetchOptions`). Not in the query key: the data is the same. */
  visitor?: boolean;
  /** With `visitor`: the search this one follows. Not in the query key either. */
  nav?: V2SearchNav;
}) {
  const { tenantId, locale, callString, limit, enabled, visitor, nav } = input;
  const queryKey = v2QueryKey(tenantId, locale, callString);
  return {
    queryKey,
    enabled,
    retry: shouldRetryV2,
    // Every visitor call records a `search` event (docs/analytics-events.md), so the search on screen is
    // not called again by itself, and an answer fetched for nobody is fetched again as the visitor's.
    staleTime: (query: KeptAnswer) => {
      if (visitor && query.state.data?.background) return 0;
      return isShown(hashKey(queryKey)) ? Infinity : freshMsOf(query);
    },
    refetchOnMount: (query: KeptAnswer) =>
      Boolean(visitor && query.state.data?.background) || asksOnMount(query),
    refetchOnWindowFocus: false,
    // react-query cancels a call on unmount only when `signal` was read. A visitor's call is not cancelled:
    // Norse-API records it anyway, and a remounted page needs its answer and searchId.
    queryFn: (context: { signal?: AbortSignal }) =>
      fetchV2(
        tenantId,
        callString,
        limit,
        locale,
        visitor ? undefined : context.signal,
        { visitor, nav },
      ),
  };
}

/** A v2 search's react-query key; hashed, its key in `v2-showing.ts`. */
const v2QueryKey = (
  tenantId: string | undefined,
  locale: string | undefined,
  callString: string,
) => ['v2-search', tenantId, locale, callString] as const;

const V2SeedContext = createContext<V2Seed | null>(null);

const V2PageNavContext = createContext<V2SearchNav | undefined>(undefined);

export function V2SeedProvider({
  seed,
  nav,
  children,
}: {
  seed: V2Seed | undefined;
  /** The parent the server took from the nav-from cookie, when the browser runs the page's search. */
  nav?: V2SearchNav;
  children: ReactNode;
}) {
  return createElement(
    V2SeedContext.Provider,
    { value: seed ?? null },
    createElement(V2PageNavContext.Provider, { value: nav }, children),
  );
}

export function useV2Locale(): string | undefined {
  const { i18n } = useTranslation();
  return i18n.language || undefined;
}

const RESULTS_PATH = /(^|\/)search$/;

export const v2SearchActive = (
  v2On: boolean | undefined,
  query: string,
  pathname: string | null,
): boolean =>
  Boolean(v2On) && (query !== '' || RESULTS_PATH.test(pathname ?? ''));

function useResultsBlockedWithoutPlace(): boolean {
  const { params } = useV2Url();
  const pathname = usePathname();
  const { featureFlags } = useAppConfig();
  const searchLocation = useAtomValue(searchLocationAtom);
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  if (!RESULTS_PATH.test(pathname ?? '') || params.get('refine') === '1')
    return false;
  return resultsBlockedWithoutPlace({
    requireLocation: featureFlags.requireUserLocation === true,
    urlLocation: params.get('location'),
    urlCoords: params.get('coords'),
    searchLocation,
    searchCoordinates,
    searchRegion: searchRegion ?? params.get('region'),
  });
}

/**
 * False in the first render of a URL whose search may still change (`browserMayChangeSearch`): a call made
 * from it could be followed by another with the final parameters, and both would be recorded.
 */
function useSearchSettled(rawSearch: string): boolean {
  const [settled, setSettled] = useState<string>();
  useEffect(() => setSettled(rawSearch), [rawSearch]);
  return (
    settled === rawSearch ||
    !browserMayChangeSearch(new URLSearchParams(rawSearch))
  );
}

export function useV2Search() {
  const { params, query: urlQuery } = useV2Url();
  const { tenantId, featureFlags, search } = useAppConfig();
  const locale = useV2Locale();
  const v2On = featureFlags.enableV2Api;
  const query = v2On ? urlQuery : '';
  const pathname = usePathname();
  const active = v2SearchActive(v2On, query, pathname);
  const callString = useMemo(
    () => v2PageCall(params, search.resultsLimit),
    [params, search.resultsLimit],
  );
  const placeBlocked = useResultsBlockedWithoutPlace();
  const seed = useContext(V2SeedContext);
  const seeded = v2On && seedMatches(seed, tenantId, callString) ? seed : null;
  const pageNav = useContext(V2PageNavContext);
  const rawSearch = useSearchParams()?.toString() ?? '';
  // Results held back until a place is given are not shown: no search event.
  const visitor = !placeBlocked;
  const key = hashKey(v2QueryKey(tenantId, locale, callString));

  const held = !useSearchSettled(rawSearch);

  const result = useQuery({
    initialData: seeded?.data,
    initialDataUpdatedAt: seeded ? seedSeenAt(seeded) : undefined,
    ...v2SearchQueryOptions({
      tenantId,
      locale,
      callString,
      limit: search.resultsLimit,
      enabled: Boolean(active && tenantId) && !held,
      visitor,
      // What the visitor just did wins: `pageNav` is of the last server render, and a new distance is
      // searched before the URL and that render follow.
      nav: nextNavFor(key) ?? pageNav,
    }),
    placeholderData: active ? keepPreviousData : undefined,
  });

  const showing = active && tenantId && visitor ? key : '';
  useEffect(() => (showing ? enterShowing(showing) : undefined), [showing]);

  const isBackground =
    !result.isPlaceholderData && result.data?.background === true;
  // A background call was still running when these results opened, and they got its answer: make the
  // visitor's own call once. (`staleTime` covers a background answer that was there already.)
  const { refetch } = result;
  const askedFor = useRef('');
  // `held` too: `refetch` ignores `enabled`.
  const unrecorded = !held && isBackground && !result.isFetching;
  useEffect(() => {
    if (!showing || !unrecorded || askedFor.current === showing) return;
    askedFor.current = showing;
    void refetch({ cancelRefetch: false });
  }, [showing, unrecorded, refetch]);

  const answer = seededResult(result, seeded, typeof window === 'undefined');
  const data = useMemo(
    () => (placeBlocked ? crisisOnlyOf(answer.data) : answer.data),
    [placeBlocked, answer.data],
  );
  // Results fetched again only to record them are on screen already: nothing is loading for the visitor.
  // An incomplete answer does load: the new call may complete it, and "reload" must not send another.
  const loading =
    (answer.isFetching && (!isBackground || isPartialAnswer(answer.data))) ||
    (held && (!answer.data || answer.isPlaceholderData));
  return {
    ...answer,
    data,
    isFetching: loading && !placeBlocked,
    query,
    active,
    placeBlocked,
  };
}

export function useV2Facets(tab: string | null) {
  const { data } = useV2Search();
  const params = useSearchParams()!;
  return useMemo(
    () =>
      facetsToFilters(data && facetsOfTab(data, tab), activeFiltersOf(params)),
    [data, params, tab],
  );
}

export function v2PrefetchOptions(
  input: Omit<Parameters<typeof v2SearchQueryOptions>[0], 'enabled'>,
) {
  return { ...v2SearchQueryOptions({ ...input, enabled: true }), retry: false };
}

/** A results page loaded into the list (`visitor: true`) or read for a lookup, such as finding a pin's page. */
export function v2PageLoadOptions(
  input: Parameters<typeof v2PrefetchOptions>[0],
) {
  return v2SearchQueryOptions({ ...input, enabled: true });
}

export function useV2Prefetch() {
  const { params } = useV2Url();
  const { tenantId, search } = useAppConfig();
  const locale = useV2Locale();
  const queryClient = useQueryClient();
  return useCallback(
    async (changes: V2Changes) => {
      const callString = v2CallString(nextV2Params(params, changes));
      await queryClient
        .fetchQuery(
          v2PrefetchOptions({
            tenantId,
            locale,
            callString,
            limit: search.resultsLimit,
          }),
        )
        .catch(() => undefined);
    },
    [params, queryClient, tenantId, search, locale],
  );
}

function rememberAnswer(changes: V2Changes, next: URLSearchParams) {
  if (typeof changes.urgency === 'string') {
    markUrgency(v2QueryText(next), changes.urgency);
  }
}

export const skippedQuestionAtom = atom<
  { query: string; id: string } | undefined
>(undefined);

export const answerTrailAtom = atomWithStorage<TrailEntry[]>(
  'v2-answer-trail',
  [],
  createJSONStorage<TrailEntry[]>(() => sessionStorage),
);

export const needLabelMemoryAtom = atom<Record<string, string>>({});

export function useNeedLabels(
  data: V2Response | null | undefined,
): Map<string, string> {
  const [memory, setMemory] = useAtom(needLabelMemoryAtom);
  const answered = useAnsweredNeedQuestion();
  const current = useMemo(() => needLabelsOf(data, answered), [data, answered]);
  useEffect(() => {
    const added = [...current].filter(
      ([code, label]) => memory[code] !== label,
    );
    if (added.length > 0) {
      setMemory((prev) => ({ ...prev, ...Object.fromEntries(added) }));
    }
  }, [current, memory, setMemory]);
  return useMemo(
    () => new Map([...Object.entries(memory), ...current]),
    [memory, current],
  );
}

export function useAnsweredNeedQuestion() {
  const { params, query, needs } = useV2Url();
  const { tenantId, featureFlags, search } = useAppConfig();
  const locale = useV2Locale();
  const pathname = usePathname();
  const placeBlocked = useResultsBlockedWithoutPlace();
  const callString = v2CallString(
    nextV2Params(params, {
      needs: null,
      not_needed: null,
      unanswered: null,
      passed_needs: null,
    }),
  );
  const { data } = useQuery(
    v2SearchQueryOptions({
      tenantId,
      locale,
      callString,
      limit: search.resultsLimit,
      enabled:
        v2SearchActive(featureFlags.enableV2Api, query, pathname) &&
        Boolean(tenantId && needs.length) &&
        !placeBlocked,
    }),
  );
  return answeredNeedQuestionOf(data, needs);
}

export function useAnswerCount(): number {
  const { query } = useV2Url();
  const trail = useAtomValue(answerTrailAtom);
  return trail.filter((entry) => entry.query === query).length;
}

/**
 * The part of `useMarkNextSearch` the nav-from cookie can't do, for a change made with v1's
 * `updateSearch` (a distance, a filter): the browser may search before the next server render.
 */
export function useMarkNextV2Call() {
  const searchId = useOptionalSearchResults()?.searchId;
  const { tenantId, search, featureFlags } = useAppConfig();
  const locale = useV2Locale();
  const v2On = featureFlags.enableV2Api;
  const { resultsLimit } = search;
  return useCallback(
    (next: URLSearchParams, refinementType: RefinementType) => {
      if (!v2On) return;
      const call = v2PageCall(next, resultsLimit);
      markNextSearch(
        hashKey(v2QueryKey(tenantId, locale, call)),
        searchId ? { searchId, refinementType } : undefined,
      );
    },
    [v2On, searchId, resultsLimit, tenantId, locale],
  );
}

/**
 * Before a navigation from the search on screen (`params`) to `next`: names it as the parent of the next
 * search (docs/nav-from.md). Only a change that makes a new search (any other would leave the cookie for an
 * unrelated page render), and not a new text, which starts over as on v1.
 */
function useMarkNextSearch() {
  const { params } = useV2Url();
  const { tenantId, search } = useAppConfig();
  const locale = useV2Locale();
  const markRefinement = useMarkRefinement();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { resultsLimit } = search;
  return useCallback(
    (next: URLSearchParams, refinementType: RefinementType, href: string) => {
      if (v2QueryText(next) !== v2QueryText(params)) return;
      const [from, to] = [params, next].map((search) =>
        v2QueryKey(tenantId, locale, v2PageCall(search, resultsLimit)),
      );
      const key = hashKey(to);
      if (key === hashKey(from)) {
        if (href.split('?')[0] !== pathname) carryShowing(key);
        return;
      }
      markRefinement(refinementType, href);
      const searchId = queryClient.getQueryData<V2Response>(from)?.searchId;
      markNextSearch(key, searchId ? { searchId, refinementType } : undefined);
    },
    [
      params,
      resultsLimit,
      tenantId,
      locale,
      markRefinement,
      pathname,
      queryClient,
    ],
  );
}

export function useAnswerBack(placement: 'results' | 'guide' = 'results') {
  const { query, params } = useV2Url();
  const pathname = usePathname();
  const router = useRouter();
  const [trail, setTrail] = useAtom(answerTrailAtom);
  const [, startTransition] = useTransition();
  const markNext = useMarkNextSearch();
  const target = backParams(trail, query, params);
  const answered = trail.some((e) => e.query === query && e.answers);
  const go = (next: URLSearchParams) => {
    if (placement === 'results') next.delete('refine');
    const history = placement === 'results' ? 'push' : 'replace';
    const href = `${pathname}?${next.toString()}`;
    markNext(next, 'refine', href);
    startTransition(() => {
      router[history](href, { scroll: false });
    });
  };
  const back = () => {
    if (!target) return;
    setTrail(target.rest);
    go(target.params);
  };
  const clearAnswers = () => {
    setTrail(trail.filter((entry) => entry.query !== query));
    go(clearAnswersParams(params));
  };
  return {
    canGoBack: target !== null,
    answered,
    back,
    clearAnswers,
  };
}

export function useV2Navigate(defaultHistory: 'push' | 'replace' = 'push') {
  const { params, query, needs, notNeeded, unanswered } = useV2Url();
  const marks = useMemo(
    () => ({ needs, notNeeded, unanswered }),
    [needs, notNeeded, unanswered],
  );
  const setTrail = useSetAtom(answerTrailAtom);
  const appConfig = useAppConfig();
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const markNext = useMarkNextSearch();
  useReportResultsLoading(isPending);

  const write = useCallback(
    (
      changes: V2Changes,
      history = defaultHistory,
      answered = 'asked' in changes,
      answers?: TrailAnswer[],
    ) => {
      const next = nextV2Params(params, changes);
      rememberAnswer(changes, next);
      if (answered) {
        const entry = { query, params: params.toString(), answers };
        setTrail((trail) =>
          pushTrail(
            trail.filter((e) => e.query === query),
            entry,
          ),
        );
      }
      if (Array.isArray(changes.needs) && !('asked' in changes)) {
        const kept = new Set(changes.needs);
        const dropped = needs.filter((code) => !kept.has(code));
        if (dropped.length > 0) {
          setTrail((trail) =>
            dropped.reduce<TrailEntry[]>(
              (acc, code) => dropNeedFromTrail(acc, code),
              trail,
            ),
          );
        }
      }
      const href = `${pathname}?${next.toString()}`;
      markNext(
        next,
        answerRefinementType(changes.asked, Boolean(answers?.length)),
        href,
      );
      startTransition(() => {
        router[history](href, { scroll: false });
      });
    },
    [
      params,
      query,
      needs,
      pathname,
      router,
      setTrail,
      defaultHistory,
      markNext,
    ],
  );

  const answer = useCallback(
    (
      question: V2Question,
      picked: string[],
      extra: V2Changes = {},
      how: AnswerHow = 'skip',
    ) => {
      write(
        {
          ...answerChanges(question, picked, marks, how),
          ...extra,
        },
        defaultHistory,
        true,
        answersOf(question, picked, how),
      );
    },
    [marks, write, defaultHistory],
  );

  const toResults = useCallback(
    (changes: V2Changes = {}, history = defaultHistory) => {
      const next = nextV2Params(params, changes);
      rememberAnswer(changes, next);
      const href = resultsUrlFor(
        next.toString(),
        appConfig.search.searchEngine,
      );
      markNext(next, 'refine', href);
      startTransition(() => {
        router[historyFromOverlay(history)](href, { scroll: true });
      });
    },
    [appConfig.search.searchEngine, params, router, defaultHistory, markNext],
  );

  const answerToResults = useCallback(
    (question: V2Question, picked: string[]) =>
      toResults(answerChanges(question, picked, marks)),
    [marks, toResults],
  );

  return { write, answer, toResults, answerToResults, isPending };
}
