'use client';

import { getCookies } from 'cookies-next/client';

import { Resource } from '@/types/resource';

import { ResultType } from '../store/results';
import {
  USER_PREF_COUNTRY,
  USER_PREF_DISTRICT,
  USER_PREF_PLACE,
  USER_PREF_REGION,
} from './constants';

const TAG_MANAGER_FIELDS = [
  'query',
  'query_label',
  'query_type',
  'results',
  'taxonomy',
  'title',
  'id',
  'page',
  'country',
  'district',
  'place',
  'region',
  'city',
  'zip',
  'session_id',
  'query_value',
  'results_count',
  'timestamp',
] as const;

type TagManagerEvent = { event: string } & Partial<
  Record<(typeof TAG_MANAGER_FIELDS)[number], unknown>
>;

const SENT_KEYS = new Set<string>(['event', ...TAG_MANAGER_FIELDS]);

export interface SearchLocationContext {
  place?: string | null;
  postcode?: string | null;
}

const isDevelopment = process.env.NODE_ENV === 'development';

const normalizeStringValue = (
  value: string | string[] | null | undefined,
): string | null => {
  if (Array.isArray(value)) {
    const normalizedArray = value
      .map((item) => item?.trim())
      .filter((item) => Boolean(item));
    return normalizedArray.length > 0 ? normalizedArray.join(',') : null;
  }

  const normalized = value?.trim();
  return normalized ? normalized : null;
};

const buildNorseSearchEvent = (
  query: any,
  total: number | undefined,
  sessionId: string,
  locationContext?: SearchLocationContext | null,
): TagManagerEvent => {
  const queryValue = normalizeStringValue(query?.query);
  const queryLabel = normalizeStringValue(query?.query_label) ?? queryValue;
  const queryType = normalizeStringValue(query?.query_type);

  return {
    event: 'norse_search',
    session_id: sessionId || null,
    query_label: queryLabel,
    query_value: queryValue,
    query_type: queryType,
    results_count: typeof total === 'number' ? total : null,
    zip: normalizeStringValue(locationContext?.postcode),
    city: normalizeStringValue(locationContext?.place),
    timestamp: new Date().toISOString(),
  };
};

const getFromSessionStorage = (key: string, sessionId: string) => {
  if (key == null) return;

  const itemKey = `event.${sessionId}.${key}`; // event.1234.pageview
  return JSON.parse(sessionStorage.getItem(itemKey) || 'null');
};

const setSessionStorage = (key: string, value: any, sessionId: string) => {
  if (key == null || value == null) return;

  const itemKey = `event.${sessionId}.${key}`; // event.1234.pageview
  sessionStorage.setItem(itemKey, JSON.stringify(value || {}));
};

export const createFeedbackEvent = (e: any) => {
  if (isDevelopment) {
    console.log({
      event: '/// FEEDBACK EVENT ///',
      data: e,
    });
  }
};

export const createPageViewEvent = (e: any, sessionId: string) => {
  const eventExists = getFromSessionStorage(`pageview-${e.url}`, sessionId);

  if (!eventExists) {
    const newEvent = {
      event: 'pageview',
      page: e.url,
    };

    createEvent(newEvent);
    setSessionStorage(`pageview-${e.url}`, newEvent, sessionId);
  }
};

export const createReferralEvent = (
  referralType: 'call_referral' | 'website_referral' | 'directions_referral',
  resourceId: string,
  resource: Partial<ResultType> | Partial<Resource>,
  query: any,
  sessionId: string,
) => {
  const eventExists = getFromSessionStorage(
    `referral.${resourceId}`,
    sessionId,
  );

  if (!eventExists) {
    if (isDevelopment) {
      console.log({
        event: '/// REFERRAL EVENT ///',
        data: { referralType, resourceId, resource },
      });
    }

    const newEvent = {
      event: 'referral',
      ...resource,
      ...query,
      title: resource.name,
    };

    createEvent(newEvent);
    setSessionStorage(`referral.${resourceId}`, newEvent, sessionId);
  }

  const eventExists2 = getFromSessionStorage(
    `${referralType}.${resourceId}`,
    sessionId,
  );
  if (!eventExists2) {
    if (isDevelopment) {
      console.log({
        event: '/// REFERRAL EVENT ///',
        data: { referralType, resourceId, resource },
      });
    }

    const newEvent = {
      event: referralType,
      ...resource,
      ...query,
      title: resource.name,
    };

    createEvent(newEvent);
    setSessionStorage(`${referralType}.${resourceId}`, newEvent, sessionId);
  }
};

export const createResultsEvent = (
  e: any,
  query: any,
  sessionId: string,
  locationContext?: SearchLocationContext | null,
) => {
  if (query.query_type === 'taxonomy') {
    const eventExists = getFromSessionStorage(
      `search.${query.query}`,
      sessionId,
    );
    const cookies = getCookies() ?? {};

    if (!eventExists) {
      const newEvent = {
        event: 'search',
        ...query,
        results: e.total,
        country: cookies[USER_PREF_COUNTRY] ?? null,
        district: cookies[USER_PREF_DISTRICT] ?? null,
        place: cookies[USER_PREF_PLACE] ?? null,
        region: cookies[USER_PREF_REGION] ?? null,
      };
      const searchEvent = buildNorseSearchEvent(
        query,
        e.total,
        sessionId,
        locationContext,
      );
      createEvent(newEvent);
      createEvent(searchEvent);
      setSessionStorage(`search.${query.query}`, newEvent, sessionId);

      const taxonomies = (query?.query as string)?.split(',') ?? [];
      for (const taxonomy of taxonomies) {
        const eventExists = getFromSessionStorage(
          `taxonomy.${taxonomy}`,
          sessionId,
        );

        if (!eventExists) {
          const newEvent = {
            event: 'taxonomy',
            taxonomy: taxonomy,
            ...query,
            results: e.total,
          };

          createEvent(newEvent);
          setSessionStorage(`taxonomy.${taxonomy}`, newEvent, sessionId);
        }
      }
    }
  } else {
    const eventExists = getFromSessionStorage(
      `search.${query.query}`,
      sessionId,
    );
    const cookies = getCookies() ?? {};

    if (!eventExists) {
      const newEvent = {
        event: 'search',
        ...query,
        results: e.total,
        query_label: query?.query ?? null,
        country: cookies[USER_PREF_COUNTRY] ?? null,
        district: cookies[USER_PREF_DISTRICT] ?? null,
        place: cookies[USER_PREF_PLACE] ?? null,
        region: cookies[USER_PREF_REGION] ?? null,
      };
      const searchEvent = buildNorseSearchEvent(
        query,
        e.total,
        sessionId,
        locationContext,
      );
      createEvent(newEvent);
      createEvent(searchEvent);

      setSessionStorage(`search.${query.query}`, newEvent, sessionId);
    }
  }
};

const crisisEventsSent = new Set<string>();

export const createCrisisResultsEvent = (query: string, total: number) => {
  if (crisisEventsSent.has(query)) return;
  crisisEventsSent.add(query);
  createEvent({
    event: 'search',
    query,
    results: total,
    session_id: null,
    country: null,
    district: null,
    place: null,
    region: null,
    zip: null,
    city: null,
  });
};

export function createEvent(event: TagManagerEvent) {
  if (typeof window !== 'undefined' && window.dataLayer) {
    window.dataLayer.push(
      Object.fromEntries(
        Object.entries(event).filter(([key]) => SENT_KEYS.has(key)),
      ),
    );
  }
}
