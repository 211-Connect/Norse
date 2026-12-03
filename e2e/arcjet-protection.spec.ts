import { type APIRequestContext, devices } from '@playwright/test';

import {
  getCurrentTenantEnv,
  getCurrentTenantKey,
  isArcjetEnforcedForCurrentTenant,
} from './fixtures/tenants';
import { expect, test } from './helpers';

/**
 * Arcjet bot protection really answers 403 on an enforced host
 * (docs/bot-protection.md): a bot user agent on a page and on the pins
 * route, and a browser user agent once it goes over the per-IP rate limit.
 * Skips where the tenant's `arcjetEnforced` is false.
 *
 * Plain API requests, never the browser `context`, so they never carry the
 * e2e bypass header. The rate-limit test leaves this runner's IP denied for
 * the TTL Arcjet returns; the rest of the suite is unaffected because the
 * bypass skips Arcjet altogether.
 */

/** `ARCJET_RATE_LIMIT_PER_MINUTE` on the app (default 60). */
const RATE_LIMIT_PER_MINUTE = Number(
  process.env.E2E_ARCJET_RATE_LIMIT_PER_MINUTE ?? 60,
);
/** Requests in flight at once, so the limit is crossed well within a minute. */
const RATE_LIMIT_CONCURRENCY = 10;
/** Margin over the limit for requests the window already counted or dropped. */
const RATE_LIMIT_MARGIN = 30;

const BOT_USER_AGENT = 'curl/8.7.1';
const BROWSER_USER_AGENT = devices['Desktop Chrome'].userAgent;

/** The branded body from `forbidden.tsx`, so a CDN 403 can't pass for ours. */
const FORBIDDEN_HEADING = 'A note from Connect211';

/**
 * A route handler covered by Arcjet that answers before any search: without
 * a locale it returns 400 once Arcjet lets it through, so each request is
 * cheap.
 */
const PINS_PATH = '/api/search-pins';

test.describe('Arcjet bot protection', () => {
  test.skip(
    !isArcjetEnforcedForCurrentTenant(),
    `Arcjet is not enforced on ${getCurrentTenantKey()} ${getCurrentTenantEnv()}`,
  );
  // The rate-limit test must not share the window with the bot test.
  test.describe.configure({ mode: 'serial' });

  let api: APIRequestContext | undefined;

  test.afterEach(async () => {
    await api?.dispose();
    api = undefined;
  });

  test('a bot user agent gets the 403 page and a 403 from the pins route', async ({
    playwright,
    baseURL,
  }) => {
    api = await playwright.request.newContext({
      baseURL,
      userAgent: BOT_USER_AGENT,
    });

    const page = await api.get('/en/search?query=food');
    expect(page.status()).toBe(403);
    expect(await page.text()).toContain(FORBIDDEN_HEADING);

    const pins = await api.get(PINS_PATH);
    expect(pins.status()).toBe(403);
    expect(await pins.json()).toEqual({ error: 'Forbidden' });
  });

  test('a browser over the per-IP rate limit gets a 403', async ({
    playwright,
    baseURL,
  }) => {
    api = await playwright.request.newContext({
      baseURL,
      userAgent: BROWSER_USER_AGENT,
      extraHTTPHeaders: { accept: 'application/json' },
    });

    // Under the limit a browser is let through: the route's own 400.
    const first = await api.get(PINS_PATH);
    expect(
      first.status(),
      'a browser user agent should pass Arcjet before the limit',
    ).toBe(400);

    const maxRequests = RATE_LIMIT_PER_MINUTE + RATE_LIMIT_MARGIN;
    let sent = 1;
    let deniedAt: number | undefined;
    while (deniedAt === undefined && sent < maxRequests) {
      const batch = Math.min(RATE_LIMIT_CONCURRENCY, maxRequests - sent);
      const statuses = await Promise.all(
        Array.from({ length: batch }, () =>
          api!.get(PINS_PATH).then((r) => r.status()),
        ),
      );
      const unexpected = statuses.filter((s) => s !== 400 && s !== 403);
      expect(unexpected, 'only 400 (allowed) or 403 (denied)').toEqual([]);
      if (statuses.includes(403)) deniedAt = sent + statuses.indexOf(403) + 1;
      sent += batch;
    }

    expect(
      deniedAt,
      `no 403 within ${maxRequests} requests (limit ${RATE_LIMIT_PER_MINUTE}/min)`,
    ).toBeDefined();
    // Denied for the rate, not the client: well past the first request.
    expect(deniedAt!).toBeGreaterThan(RATE_LIMIT_PER_MINUTE / 2);
  });
});
