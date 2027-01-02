import type { QueryClient, QueryKey } from '@tanstack/react-query';

import {
  emergencyQuestionOf,
  isSoftEmergency,
  isNonEmergencyUrgency,
  isV2Body,
} from './v2-contract';

export type EmergencyState = { fired: boolean; popup: boolean };

export const EMERGENCY_WAIT_MS = 20_000;

function answersQuery(
  key: QueryKey,
  tenantId: string | undefined,
  query: string,
): boolean {
  const [name, tenant, , callString] = key;
  if (name !== 'v2-search' || tenant !== tenantId) return false;
  const call = new URLSearchParams(String(callString));
  if (isNonEmergencyUrgency(call.get('urgency'))) return false;
  return (call.get('query') ?? call.get('taxonomy'))?.trim() === query;
}

function stateOf(data: unknown): EmergencyState | null {
  if (!isV2Body(data)) return null;
  const question = emergencyQuestionOf(data);
  return {
    fired: Boolean(question),
    popup: Boolean(question) && !isSoftEmergency(question),
  };
}

export function watchEmergency(
  client: QueryClient,
  tenantId: string | undefined,
  query: string,
  waitMs: number = EMERGENCY_WAIT_MS,
): Promise<EmergencyState | null> {
  const text = query.trim();
  const cache = client.getQueryCache();
  for (const entry of cache.findAll({ queryKey: ['v2-search', tenantId] })) {
    if (!answersQuery(entry.queryKey, tenantId, text)) continue;
    const state = stateOf(entry.state.data);
    if (state) return Promise.resolve(state);
  }
  return new Promise((resolve) => {
    const done = (state: EmergencyState | null) => {
      clearTimeout(timer);
      unsubscribe();
      resolve(state);
    };
    const unsubscribe = cache.subscribe(({ query: entry }) => {
      if (!answersQuery(entry.queryKey, tenantId, text)) return;
      const state = stateOf(entry.state.data);
      if (state) done(state);
    });
    const timer = setTimeout(() => done(null), waitMs);
  });
}
