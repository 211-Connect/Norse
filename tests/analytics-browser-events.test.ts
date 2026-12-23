// AnalyticsV2 browser events (ISS-3172, docs/analytics-events.md "Browser events"): the page queue and
// what the interactions route forwards to Norse-API.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { validate, version } from 'uuid';

import {
  createBrowserEventQueue,
  FLUSH_AT_EVENTS,
  FLUSH_INTERVAL_MS,
} from '../src/app/(app)/shared/lib/browser-events';
import { BROWSER_EVENT_NAMES } from '../src/lib/analytics-events/browser-events';
import {
  browserEventsEnabled,
  interactionEvents,
  isSessionId,
} from '../src/lib/analytics-events/interactions';
import { analyticsLocale } from '../src/lib/analytics-events/locale';
import { ENDPOINT_LIMITS } from '../src/lib/public-endpoint/limits';

const TENANT = '0b5f6c1e-3c39-4c0e-9d1f-1f4b0c0c0a11';
const WEBSITE = 'c5a1d6f0-7d2e-4b8a-9b1f-2e3d4c5b6a70';
const SESSION = '0123456789abcdef0123456789abcdef';

type Sent = Record<string, unknown>;

function harness({ running = true } = {}) {
  const posts: string[] = [];
  const beacons: string[] = [];
  let beaconAccepts = true;
  const timers: { run: () => void; ms: number; cleared: boolean }[] = [];
  const queue = createBrowserEventQueue({
    transport: {
      post: (body) => posts.push(body),
      beacon: (body) => {
        beacons.push(body);
        return beaconAccepts;
      },
    },
    now: () => new Date('2026-12-23T10:00:00.000Z'),
    locale: () => 'zh-Hant',
    setTimer: (run, ms) => {
      const timer = { run, ms, cleared: false };
      timers.push(timer);
      return timer;
    },
    clearTimer: (timer) => {
      (timer as { cleared: boolean }).cleared = true;
    },
  });
  if (running) queue.resume();
  const sent = (bodies: string[]) =>
    bodies.map((body) => (JSON.parse(body) as { events: Sent[] }).events);
  return {
    queue,
    posts,
    beacons,
    timers,
    sent,
    refuseBeacon: () => {
      beaconAccepts = false;
    },
  };
}

const languageSwitch = {
  event: 'language_switch',
  destinationLanguage: 'es',
} as const;

describe('createBrowserEventQueue', () => {
  test('stamps a UUIDv7 eventId, eventVersion, clientTs and locale when the event happens', () => {
    const { queue, posts, sent } = harness();
    queue.track(languageSwitch);
    queue.flush();
    const [[event]] = sent(posts);
    const { eventId, ...rest } = event;
    assert.ok(typeof eventId === 'string' && validate(eventId));
    assert.equal(version(eventId as string), 7);
    assert.deepEqual(rest, {
      event: 'language_switch',
      destinationLanguage: 'es',
      eventVersion: 1,
      clientTs: '2026-12-23T10:00:00.000Z',
      locale: 'zh-hant',
    });
  });

  test(`sends ${FLUSH_INTERVAL_MS} ms after the first waiting event, with one timer`, () => {
    const { queue, posts, timers, sent } = harness();
    queue.track(languageSwitch);
    queue.track({ event: 'safe_exit_click' });
    assert.equal(timers.length, 1);
    assert.equal(timers[0].ms, FLUSH_INTERVAL_MS);
    assert.equal(posts.length, 0);
    timers[0].run();
    assert.equal(sent(posts)[0].length, 2);
    assert.equal(queue.size(), 0);
  });

  test(`sends at once at ${FLUSH_AT_EVENTS} events and clears the timer`, () => {
    const { queue, posts, timers, sent } = harness();
    for (let i = 0; i < FLUSH_AT_EVENTS; i += 1) queue.track(languageSwitch);
    assert.equal(sent(posts)[0].length, FLUSH_AT_EVENTS);
    assert.equal(timers[0].cleared, true);
  });

  test('on hold (before the setup runs) events wait, the newest kept, and go on resume', () => {
    const { queue, posts, timers, sent } = harness({ running: false });
    for (let i = 0; i < FLUSH_AT_EVENTS + 3; i += 1) {
      queue.track({ event: 'callout_click', calloutType: `c${i}` });
    }
    queue.flush();
    queue.flushOnLeave();
    assert.equal(posts.length, 0);
    assert.equal(timers.length, 0);
    assert.equal(queue.size(), FLUSH_AT_EVENTS);

    queue.resume();
    const [batch] = sent(posts);
    assert.equal(batch.length, FLUSH_AT_EVENTS);
    assert.equal(batch[0].calloutType, 'c3');
  });

  test('a few held events go on the timer after resume', () => {
    const { queue, posts, timers } = harness({ running: false });
    queue.track(languageSwitch);
    queue.resume();
    assert.equal(posts.length, 0);
    assert.equal(timers.length, 1);
    timers[0].run();
    assert.equal(posts.length, 1);
  });

  test('discard (browser events off) drops what waited and records nothing more', () => {
    const { queue, posts, beacons } = harness({ running: false });
    queue.track(languageSwitch);
    queue.discard();
    queue.track(languageSwitch);
    queue.flush();
    queue.flushOnLeave();
    assert.equal(queue.size(), 0);
    assert.equal(posts.length + beacons.length, 0);
  });

  test('on leaving the page it uses sendBeacon, and a keepalive post when the beacon is refused', () => {
    const first = harness();
    first.queue.track(languageSwitch);
    first.queue.flushOnLeave();
    assert.equal(first.beacons.length, 1);
    assert.equal(first.posts.length, 0);

    const second = harness();
    second.refuseBeacon();
    second.queue.track(languageSwitch);
    second.queue.flushOnLeave();
    assert.equal(second.beacons.length, 1);
    assert.equal(second.posts.length, 1);
  });

  test('sends nothing when nothing waits', () => {
    const { queue, posts, beacons } = harness();
    queue.flush();
    queue.flushOnLeave();
    assert.equal(posts.length + beacons.length, 0);
  });

  test('never throws, even when sending fails', () => {
    const queue = createBrowserEventQueue({
      transport: {
        post: () => {
          throw new Error('offline');
        },
        beacon: () => {
          throw new Error('offline');
        },
      },
      setTimer: () => undefined,
      clearTimer: () => undefined,
    });
    queue.resume();
    assert.doesNotThrow(() => {
      queue.track(languageSwitch);
      queue.flush();
      queue.track(languageSwitch);
      queue.flushOnLeave();
    });
  });
});

describe('interactionEvents', () => {
  const context = {
    tenantId: TENANT,
    sessionId: SESSION,
    websiteId: WEBSITE,
    userCoordinates: [-120.51, 46.6] as [number, number],
  };
  /** An event as the page queue sends it. */
  const fromPage = (overrides: Sent = {}): Sent => ({
    ...languageSwitch,
    eventId: '019b4b5c-1a2b-7c3d-8e4f-5a6b7c8d9e0f',
    eventVersion: 1,
    clientTs: '2026-12-23T10:00:00.000Z',
    locale: 'zh-hant',
    ...overrides,
  });

  test('sets session, tenant, website, surface and userCoordinates from the request, dropping what the page sent', () => {
    const result = interactionEvents(
      {
        events: [
          fromPage({
            tenantId: 'other-tenant',
            sessionId: 'other-session',
            websiteId: 'other-site',
            surface: 'widget',
            ts: '2020-01-01T00:00:00Z',
            consumerId: 'someone',
            userPlace: { zip: '00000' },
            userCoordinates: [0, 0],
          }),
        ],
      },
      context,
    );
    assert.deepEqual(result, {
      events: [
        {
          ...fromPage(),
          tenantId: TENANT,
          sessionId: SESSION,
          surface: 'website',
          websiteId: WEBSITE,
          userCoordinates: [-120.51, 46.6],
        },
      ],
      dropped: [],
    });
  });

  test('leaves out a websiteId that is not a UUID and coordinates the visitor did not share', () => {
    const result = interactionEvents(
      { events: [fromPage()] },
      { tenantId: TENANT, sessionId: SESSION, websiteId: 'not-a-uuid' },
    );
    assert.ok('events' in result);
    assert.equal('websiteId' in result.events[0], false);
    assert.equal('userCoordinates' in result.events[0], false);
  });

  test('drops only the events Norse-API would refuse over a field the page makes, naming the field', () => {
    const result = interactionEvents(
      {
        events: [
          fromPage({ eventId: '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e' }),
          fromPage({ eventVersion: 2 }),
          fromPage({ clientTs: '1969-12-31T23:59:59.000Z' }),
          fromPage({ clientTs: '+010000-01-01T00:00:00.000Z' }),
          fromPage({ locale: 'x-default' }),
          fromPage({ destinationLanguage: 'zh-Hant' }),
          fromPage({
            event: 'callout_click',
            destinationLanguage: undefined,
            calloutType: 'a\u0000b',
          }),
          fromPage({
            event: 'search_step',
            destinationLanguage: undefined,
            step: 'query_edited',
            scenario: 'clarify_low_info',
            flowId: '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e',
          }),
          fromPage({
            event: 'search_step',
            destinationLanguage: undefined,
            step: 'query_edited',
            scenario: 'clarify_low_info',
          }),
          fromPage(),
          fromPage({
            event: 'search_step',
            destinationLanguage: undefined,
            step: 'query_edited',
            scenario: 'clarify_low_info',
            flowId: '019b4b5c-1a2b-7c3d-8e4f-5a6b7c8d9eff',
          }),
        ],
      },
      context,
    );
    assert.ok('events' in result);
    assert.equal(result.events.length, 2);
    assert.deepEqual(result.dropped, [
      { index: 0, field: 'eventId' },
      { index: 1, field: 'eventVersion' },
      { index: 2, field: 'clientTs' },
      { index: 3, field: 'clientTs' },
      { index: 4, field: 'locale' },
      { index: 5, field: 'destinationLanguage' },
      { index: 6, field: 'a NUL character' },
      { index: 7, field: 'flowId' },
      { index: 8, field: 'flowId' },
    ]);
  });

  test('cuts a title longer than the contract takes', () => {
    const result = interactionEvents(
      {
        events: [
          fromPage({
            event: 'alert_click',
            destinationLanguage: undefined,
            title: 'a'.repeat(250),
          }),
        ],
      },
      context,
    );
    assert.ok('events' in result);
    assert.equal((result.events[0].title as string).length, 200);
  });

  test('refuses a body that is not 1 to 50 events', () => {
    for (const body of [
      null,
      {},
      { events: [] },
      { events: 'x' },
      { events: Array.from({ length: 51 }, () => fromPage()) },
    ]) {
      assert.ok('error' in interactionEvents(body, context));
    }
    assert.ok(
      'events' in
        interactionEvents(
          { events: Array.from({ length: 50 }, () => fromPage()) },
          context,
        ),
    );
  });

  test('refuses an unknown event and visit_link, naming its position', () => {
    for (const event of ['page_view', 'visit_link', 'search', undefined]) {
      assert.deepEqual(
        interactionEvents({ events: [fromPage(), { event }] }, context),
        { error: 'events[1].event: not a browser event' },
      );
    }
    assert.deepEqual(interactionEvents({ events: [null] }, context), {
      error: 'events[0].event: not a browser event',
    });
  });

  test('knows every browser event of the contract but visit_link', () => {
    assert.equal(BROWSER_EVENT_NAMES.size, 15);
    assert.equal(BROWSER_EVENT_NAMES.has('visit_link'), false);
  });
});

test('isSessionId: only the 32 hex characters the proxy mints', () => {
  assert.equal(isSessionId(SESSION), true);
  for (const value of [
    undefined,
    '',
    SESSION.toUpperCase(),
    `${SESSION}0`,
    'x'.repeat(32),
  ]) {
    assert.equal(isSessionId(value), false);
  }
});

test('browserEventsEnabled: only ANALYTICS_V2_BROWSER_EVENTS=true', () => {
  const original = process.env.ANALYTICS_V2_BROWSER_EVENTS;
  try {
    for (const [value, expected] of [
      ['true', true],
      ['false', false],
      ['1', false],
      [undefined, false],
    ] as const) {
      if (value === undefined) delete process.env.ANALYTICS_V2_BROWSER_EVENTS;
      else process.env.ANALYTICS_V2_BROWSER_EVENTS = value;
      assert.equal(browserEventsEnabled(), expected);
    }
  } finally {
    if (original === undefined) delete process.env.ANALYTICS_V2_BROWSER_EVENTS;
    else process.env.ANALYTICS_V2_BROWSER_EVENTS = original;
  }
});

test('the analytics limit counts per session and per IP, never per tenant', () => {
  assert.deepEqual(ENDPOINT_LIMITS.analytics, {
    windowSeconds: 60,
    visitor: 60,
    ip: 600,
  });
});

test('analyticsLocale keeps a script, so browser events match the search locale', () => {
  assert.equal(analyticsLocale('zh-Hant'), 'zh-hant');
  assert.equal(analyticsLocale('es'), 'es');
});
