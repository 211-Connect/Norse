'use client';

import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useTransition } from 'react';

import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { resultsUrlFor } from './landing';
import { v2ApiPath, v2ParamValue } from './v2-request';

import {
  isV2Body,
  answerChanges,
  nextV2Params,
  v2FilterPairs,
  withoutNX,
  type V2Changes,
  type V2Question,
  type V2Response,
} from './v2-contract';

export * from './v2-contract';

const list = (value: string | null) =>
  (value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

export function useV2Url() {
  const params = useSearchParams()!;
  const query = (params.get('query_label') ?? params.get('query') ?? '').trim();
  return {
    params,
    query,
    needs: list(withoutNX(params.get('needs'))),
    passedNeeds: list(params.get('passed_needs')),
    urgency: params.get('urgency') ?? undefined,
    refine: params.get('refine') === '1',
    asked: list(params.get('asked')),
  };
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
  if (!res.ok) throw new Error(`v2 search ${res.status}`);
  const body: unknown = await res.json();
  if (!isV2Body(body)) throw new Error('v2 search: unusable body');
  return body;
}

const CALL_KEYS = [
  'query',
  'needs',
  'passed_needs',
  'urgency',
  'clarify',
  'taxonomy',
  'location',
  'coords',
  'distance',
  'page',
  'sort',
] as const;

export function v2CallString(
  params: Pick<URLSearchParams, 'get' | 'entries'>,
): string {
  const call = new URLSearchParams();
  for (const key of CALL_KEYS) {
    const raw = v2ParamValue(params, key);
    const value = key === 'needs' ? withoutNX(raw) : raw;
    if (value) call.set(key, value);
  }
  for (const [key, value] of v2FilterPairs(params)) call.append(key, value);
  return call.toString();
}

export const V2_QUERY_RETRIES = 1;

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
    retry: V2_QUERY_RETRIES,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }: { signal?: AbortSignal }) =>
      fetchV2(tenantId, callString, limit, locale, signal),
  };
}

function useV2Locale(): string | undefined {
  const { i18n } = useTranslation();
  return i18n.language || undefined;
}

export function useV2Search() {
  const { params, query: urlQuery } = useV2Url();
  const { tenantId, featureFlags, search } = useAppConfig();
  const locale = useV2Locale();
  const v2On = featureFlags.enableV2Api;
  const query = v2On ? urlQuery : '';
  const callString = useMemo(() => v2CallString(params), [params]);

  const result = useQuery({
    ...v2SearchQueryOptions({
      tenantId,
      locale,
      callString,
      limit: search.resultsLimit,
      enabled: Boolean(query && tenantId),
    }),
    placeholderData: keepPreviousData,
  });
  return { ...result, query };
}

export function v2PrefetchOptions(
  input: Omit<Parameters<typeof v2SearchQueryOptions>[0], 'enabled'>,
) {
  return { ...v2SearchQueryOptions({ ...input, enabled: true }), retry: false };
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
    [params, queryClient, tenantId, search.resultsLimit, locale],
  );
}

export function useV2Navigate() {
  const { params, needs, passedNeeds, asked } = useV2Url();
  const appConfig = useAppConfig();
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const write = useCallback(
    (changes: V2Changes, history: 'push' | 'replace' = 'push') => {
      const next = nextV2Params(params, changes);
      startTransition(() => {
        router[history](`${pathname}?${next.toString()}`, { scroll: false });
      });
    },
    [params, pathname, router],
  );

  const answer = useCallback(
    (question: V2Question, picked: string[], extra: V2Changes = {}) => {
      write({
        asked: [...new Set([...asked, question.id])],
        ...answerChanges(question, picked, { needs, passedNeeds }),
        ...extra,
      });
    },
    [asked, needs, passedNeeds, write],
  );

  const toResults = useCallback(
    (changes: V2Changes = {}, history: 'push' | 'replace' = 'push') => {
      const next = nextV2Params(params, changes);
      startTransition(() => {
        router[history](
          resultsUrlFor(next.toString(), appConfig.search.searchEngine),
          { scroll: true },
        );
      });
    },
    [appConfig.search.searchEngine, params, router],
  );

  const answerToResults = useCallback(
    (question: V2Question, picked: string[]) =>
      toResults({
        asked: [...new Set([...asked, question.id])],
        ...answerChanges(question, picked, { needs, passedNeeds }),
      }),
    [asked, needs, passedNeeds, toResults],
  );

  return { write, answer, toResults, answerToResults, isPending };
}
