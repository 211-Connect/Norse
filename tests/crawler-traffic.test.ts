import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { ArcjetProtectResult } from '../src/lib/arcjet';
import { crawlerTrafficOf } from '../src/lib/crawler-traffic';

describe('crawlerTrafficOf', () => {
  test('a bot denial on an enforced host is blocked, under the first denied crawler', () => {
    assert.deepEqual(
      crawlerTrafficOf({
        denied: true,
        conclusion: 'DENY',
        deniedBots: ['AHREFS_CRAWLER', 'CURL'],
        reasonType: 'BOT',
      }),
      {
        crawler: 'AHREFS_CRAWLER',
        outcome: 'blocked',
        classification: 'nefarious',
      },
    );
  });

  test('an Arcjet per-IP rate-limit denial is ip_rate_limited, with no crawler', () => {
    assert.deepEqual(
      crawlerTrafficOf({
        denied: true,
        conclusion: 'DENY',
        deniedBots: [],
        reasonType: 'RATE_LIMIT',
      }),
      { crawler: '', outcome: 'ip_rate_limited', classification: 'unknown' },
    );
  });

  test('a denial that names no bot is counted under the User-Agent one', () => {
    const rateLimited: ArcjetProtectResult & { denied: true } = {
      denied: true,
      conclusion: 'DENY',
      deniedBots: [],
      reasonType: 'RATE_LIMIT',
    };
    const semrush = 'Mozilla/5.0 (compatible; SemrushBot/7~bl)';
    assert.deepEqual(crawlerTrafficOf({ ...rateLimited }, semrush), {
      crawler: 'SEMRUSH_CRAWLER',
      outcome: 'ip_rate_limited',
      classification: 'seo',
    });
    assert.equal(
      crawlerTrafficOf({ ...rateLimited }, 'Mozilla/5.0 Chrome/143.0')?.crawler,
      '',
    );
    assert.equal(
      crawlerTrafficOf(
        { ...rateLimited, deniedBots: ['CURL'], reasonType: 'BOT' },
        semrush,
      )?.crawler,
      'CURL',
      "Arcjet's own name wins",
    );
  });

  test('a denial on an observe-only host is logged', () => {
    assert.deepEqual(
      crawlerTrafficOf({
        denied: false,
        conclusion: 'DENIED_NOT_ENFORCED',
        deniedBots: ['SEMRUSH_CRAWLER'],
        reasonType: 'BOT',
      }),
      { crawler: 'SEMRUSH_CRAWLER', outcome: 'logged', classification: 'seo' },
    );
  });

  test('a browser that passed the checks is not a crawler', () => {
    const allowed = (allowedBots: string[]) =>
      crawlerTrafficOf({ denied: false, conclusion: 'ALLOW', allowedBots });
    assert.equal(allowed(['ARCJET_SIGNALS']), null);
    assert.equal(
      allowed(['ARCJET_SIGNALS', 'GOOGLE_CRAWLER'])?.crawler,
      'GOOGLE_CRAWLER',
    );
  });

  test('an allowed crawler is allowed; a plain allow is not counted', () => {
    assert.deepEqual(
      crawlerTrafficOf({
        denied: false,
        conclusion: 'ALLOW',
        allowedBots: ['GOOGLE_CRAWLER'],
      }),
      {
        crawler: 'GOOGLE_CRAWLER',
        outcome: 'allowed',
        classification: 'unknown',
      },
    );
    assert.equal(
      crawlerTrafficOf({ denied: false, conclusion: 'ALLOW' }),
      null,
    );
    assert.equal(
      crawlerTrafficOf({ denied: false, conclusion: 'ERROR' }),
      null,
    );
  });
});
