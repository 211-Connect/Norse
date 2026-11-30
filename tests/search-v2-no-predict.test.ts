import assert from 'node:assert/strict';
import { test } from 'node:test';

import { liftQueryString } from '../src/app/(app)/features/search/intent';
import { handleLegacyDeepLinks } from '../src/app/(app)/features/search/utils/handleLegacyDeepLinks';
import type { AppConfig } from '../src/types/appConfig';

function appConfigWith(enableV2Api: boolean): AppConfig {
  return {
    tenantId: 'tenant-a',
    featureFlags: { enableV2Api, requireUserLocation: false },
    search: { searchEngine: 'ai_classification' },
  } as unknown as AppConfig;
}

async function runWith(enableV2Api: boolean) {
  const urls: string[] = [];
  const realFetch = globalThis.fetch;
  process.env.PAYLOAD_CMS_URL = 'http://cms.test';
  process.env.PAYLOAD_API_ROUTE_SECRET = 'test-secret';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    if (url.includes('tenants/by-id')) {
      return Response.json({ id: 'tenant-a', api: { apiKey: 'test-key' } });
    }
    return new Response('{}', { status: 500 });
  }) as typeof fetch;
  let redirected = false;
  try {
    await handleLegacyDeepLinks({
      appConfig: appConfigWith(enableV2Api),
      intent: liftQueryString('query=food').intent,
      locale: 'en',
      skipLegacyLinkCheck: false,
    });
  } catch (error) {
    redirected = String((error as { digest?: string }).digest).startsWith(
      'NEXT_REDIRECT',
    );
  } finally {
    globalThis.fetch = realFetch;
  }
  return {
    predictCalls: urls.filter((u) => u.includes('predict')),
    redirected,
  };
}

test('F1: /search?query=food on a v2 tenant makes 0 predict calls and no redirect', async () => {
  const result = await runWith(true);
  assert.equal(result.predictCalls.length, 0);
  assert.equal(result.redirected, false);
});

test('F1: the same URL on a v1 tenant still makes the predict call', async () => {
  const result = await runWith(false);
  assert.equal(result.predictCalls.length, 1);
});
