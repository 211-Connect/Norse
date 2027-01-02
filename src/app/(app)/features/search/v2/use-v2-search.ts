'use client';

import {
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
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from 'react';

import { useTranslation } from 'react-i18next';

import { historyFromOverlay } from '@/app/(app)/shared/lib/overlay-history';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import {
  searchCoordinatesAtom,
  searchDistanceAtom,
  searchLocationAtom,
  searchRegionAtom,
  needLabelMemoryAtom,
} from '@/app/(app)/shared/store/search';

import { addChosenDistance } from '../utils/area-settings';
import { v2QueryText } from '../utils/v2-query-text';
import { resultsBlockedWithoutPlace } from './guide-rules';
import { resultsUrlFor } from './landing';
import {
  isUrgencyFromSomeoneElsesLink,
  rememberUrgencyAnsweredHere,
  subscribeUrgencyMarks,
} from './urgency-marks';
import { V2_PAGE_FRESH_MS } from './loaded-pages';
import { isPartialAnswer } from './v2-answer-blocks';
import { v2ApiPath } from './v2-request';
import { seededResult } from './v2-seed-result';
import { needLabelsOf } from './v2-results';
import { seedMatches, v2CallString, type V2Seed } from './v2-seed';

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
} from './v2-contract';

import { listOf as list, useStableList } from './stable-list';

export * from './v2-contract';
export { v2CallString };

export function useV2Url() {
  const raw = useSearchParams()!;
  const query = v2QueryText(raw);
  const foreignUrgency = useSyncExternalStore(
    subscribeUrgencyMarks,
    () => isUrgencyFromSomeoneElsesLink(query, raw.get('urgency')),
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

export async function fetchV2(
  tenantId: string | undefined,
  callString: string,
  limit: number | undefined,
  locale: string | undefined,
  signal?: AbortSignal,
): Promise<V2Response> {
  const res = await fetch(v2ApiPath(tenantId, callString, limit, locale), {
    signal,
  });
  if (!res.ok) throw new V2StatusError(res.status);
  const body = v2BodyOf(await res.json());
  if (!body) throw new Error('v2 search: unusable body');
  return body;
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
}) {
  const { tenantId, locale, callString, limit, enabled } = input;
  return {
    queryKey: ['v2-search', tenantId, locale, callString] as const,
    enabled,
    retry: shouldRetryV2,
    staleTime: freshMsOf,
    refetchOnMount: asksOnMount,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }: { signal?: AbortSignal }) =>
      fetchV2(tenantId, callString, limit, locale, signal),
  };
}

const V2SeedContext = createContext<V2Seed | null>(null);

export function V2SeedProvider({
  seed,
  children,
}: {
  seed: V2Seed | undefined;
  children: ReactNode;
}) {
  return createElement(
    V2SeedContext.Provider,
    { value: seed ?? null },
    children,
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

export const firstPageCallString = (
  params: Pick<URLSearchParams, 'get' | 'entries'>,
  limit: number | undefined,
) => v2CallString(params, { includePins: Boolean(limit && limit > 0) });

export function useV2Search() {
  const { params, query: urlQuery } = useV2Url();
  const { tenantId, featureFlags, search } = useAppConfig();
  const locale = useV2Locale();
  const v2On = featureFlags.enableV2Api;
  const query = v2On ? urlQuery : '';
  const pathname = usePathname();
  const active = v2SearchActive(v2On, query, pathname);
  const callString = useMemo(
    () => firstPageCallString(params, search.resultsLimit),
    [params, search.resultsLimit],
  );
  const placeBlocked = useResultsBlockedWithoutPlace();
  const seed = useContext(V2SeedContext);
  const seeded = v2On && seedMatches(seed, tenantId, callString) ? seed : null;

  const result = useQuery({
    initialData: seeded?.data,
    initialDataUpdatedAt: seeded?.fetchedAt,
    ...v2SearchQueryOptions({
      tenantId,
      locale,
      callString,
      limit: search.resultsLimit,
      enabled: Boolean(active && tenantId),
    }),
    placeholderData: active ? keepPreviousData : undefined,
  });
  const answer = seededResult(result, seeded, typeof window === 'undefined');
  const data = useMemo(
    () => (placeBlocked ? crisisOnlyOf(answer.data) : answer.data),
    [placeBlocked, answer.data],
  );
  return {
    ...answer,
    data,
    isFetching: answer.isFetching && !placeBlocked,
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

function rememberUrgencyAnswer(changes: V2Changes, next: URLSearchParams) {
  if (typeof changes.urgency === 'string') {
    rememberUrgencyAnsweredHere(v2QueryText(next), changes.urgency);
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

export function useAnswerBack(placement: 'results' | 'guide' = 'results') {
  const { query, params } = useV2Url();
  const pathname = usePathname();
  const router = useRouter();
  const [trail, setTrail] = useAtom(answerTrailAtom);
  const [, startTransition] = useTransition();
  const target = backParams(trail, query, params);
  const answered = trail.some((e) => e.query === query && e.answers);
  const go = (next: URLSearchParams) => {
    if (placement === 'results') next.delete('refine');
    const history = placement === 'results' ? 'push' : 'replace';
    startTransition(() => {
      router[history](`${pathname}?${next.toString()}`, { scroll: false });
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
  useReportResultsLoading(isPending);

  const write = useCallback(
    (
      changes: V2Changes,
      {
        history = defaultHistory,
        answered = 'asked' in changes,
        answers,
      }: {
        history?: typeof defaultHistory;
        answered?: boolean;
        answers?: TrailAnswer[];
      } = {},
    ) => {
      const next = nextV2Params(params, changes);
      rememberUrgencyAnswer(changes, next);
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
      startTransition(() => {
        router[history](`${pathname}?${next.toString()}`, { scroll: false });
      });
    },
    [params, query, needs, pathname, router, setTrail, defaultHistory],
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
        { answered: true, answers: answersOf(question, picked, how) },
      );
    },
    [marks, write, defaultHistory],
  );

  const toResults = useCallback(
    (changes: V2Changes = {}, history = defaultHistory) => {
      const next = nextV2Params(params, changes);
      rememberUrgencyAnswer(changes, next);
      startTransition(() => {
        router[historyFromOverlay(history)](
          resultsUrlFor(next.toString(), appConfig.search.searchEngine),
          { scroll: true },
        );
      });
    },
    [appConfig.search.searchEngine, params, router, defaultHistory],
  );

  const answerToResults = useCallback(
    (question: V2Question, picked: string[]) =>
      toResults(answerChanges(question, picked, marks)),
    [marks, toResults],
  );

  return { write, answer, toResults, answerToResults, isPending };
}
