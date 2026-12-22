'use client';

import { useEffect, useState } from 'react';

import {
  type DirectorySources,
  type TopicSource,
  listTopicSources,
} from '@/app/(app)/features/landing-pages/lib/topicSources';

// One request per tenant for every picker and status on the page (a
// template has a status per source).
const cache = new Map<string, Promise<TopicSource[]>>();

function load(tenantId: string): Promise<TopicSource[]> {
  let promise = cache.get(tenantId);
  if (!promise) {
    promise = fetch(
      `/api/resource-directories?where[tenant][equals]=${encodeURIComponent(tenantId)}&limit=1&depth=0&locale=en`,
      { credentials: 'include' },
    )
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<{ docs: DirectorySources[] }>;
      })
      .then((body) => listTopicSources(body.docs[0] ?? {}));
    // A failed load is tried again by the next component that asks.
    promise.catch(() => cache.delete(tenantId));
    cache.set(tenantId, promise);
  }
  return promise;
}

/**
 * The tenant's topic-card subtopics and search suggestions, which guide
 * sources are copied from (the same list as landing page topics).
 */
export function useDirectorySources(tenantId: string | null): {
  sources: TopicSource[] | null;
  error: string | null;
} {
  const [sources, setSources] = useState<TopicSource[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!tenantId) return;
    let cancelled = false;
    load(tenantId)
      .then((list) => !cancelled && setSources(list))
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [tenantId]);
  return { sources, error };
}
