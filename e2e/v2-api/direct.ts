import { expect } from '@playwright/test';

import type { V2ApiSite } from '../fixtures/tenants';
import type { V2Body } from './checks';

export const directApiUrl = process.env.E2E_V2_API_URL;

const SPACING_MS = Number(process.env.E2E_SEARCH_SPACING_MS ?? 3000);

let nextCallAt = 0;

async function ownSlot() {
  const at = Math.max(Date.now(), nextCallAt);
  nextCallAt = at + SPACING_MS;
  await new Promise((resolve) => setTimeout(resolve, at - Date.now()));
}

export type Params = Record<string, string | string[]>;

export type DirectBody = V2Body & {
  relevance_cutoff?: string;
  need_names?: Record<string, string>;
  debug?: unknown;
  errors?: { parameter: string | null; code: string; message: string }[];
};

type Call = {
  path?: string;
  locale?: string;
  body?: object;
};

export function directApi(site: V2ApiSite) {
  const call = async (
    params: Params,
    { path = '/v2/search', locale = 'en', body }: Call = {},
  ) => {
    const query = new URLSearchParams({ tenant_id: site.tenantId, locale });
    for (const [name, value] of Object.entries(params)) {
      for (const one of [value].flat()) query.append(name, one);
    }
    await ownSlot();
    const url = `${directApiUrl}${path}?${query}`;
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        'accept-language': locale,
        'x-tenant-id': site.tenantId,
        'x-api-key': process.env.E2E_V2_API_KEY ?? '',
        ...(body && { 'content-type': 'application/json' }),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(45_000),
    });
    return {
      url,
      status: response.status,
      body: (await response.json()) as DirectBody,
    };
  };

  const search = async (params: Params, options?: Call) => {
    const answer = await call(params, options);
    expect(answer.status, `status for ${answer.url}`).toBe(200);
    expect(
      Array.isArray(answer.body.results),
      `results[] for ${answer.url}`,
    ).toBe(true);
    return answer.body;
  };

  return { call, search };
}
