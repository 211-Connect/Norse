// AnalyticsV2 browser events (ISS-3172, docs/analytics-events.md "Browser events"): the page queue and
// what the interactions route forwards to Norse-API.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { validate, version } from 'uuid';

import {
  BrowserEventQueue,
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

const TENANT = '0b5f6c1e-3c39-4c0e-9d1f-1f4b0c0c0a11';
const WEBSITE = 'c5a1d6f0-7d2e-4b8a-9b1f-2e3d4c5b6a70';
const SESSION = '0123456789abcdef0123456789abcdef';

type Sent = Record<string, unknown>;

function harness({ routeSaysOff = false } = {}) {
  const posts: string[] = [];
  const beacons: string[] = [];
  let beaconAccepts = true;
  const timers: { run: () => void; ms: number; cleared: boolean }[] = [];
  const queue = new BrowserEventQueue({
    transport: {
      post: async (body) => {
        posts.push(body);
        return routeSaysOff;
      },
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

describe('BrowserEventQueue', () => {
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
    assert.equal(queue.size, 0);
  });

  test(`sends at once at ${FLUSH_AT_EVENTS} events and clears the timer`, () => {
    const { queue, posts, timers, sent } = harness();
    for (let i = 0; i < FLUSH_AT_EVENTS; i += 1) queue.track(languageSwitch);
    assert.equal(sent(posts)[0].length, FLUSH_AT_EVENTS);
    assert.equal(timers[0].cleared, true);
  });

  test('stops for good when the route says browser events are off', async () => {
    const { queue, posts, timers } = harness({ routeSaysOff: true });
    queue.track(languageSwitch);
    queue.flush();
    await new Promise((resolve) => setImmediate(resolve));
    queue.track(languageSwitch);
    queue.flush();
    queue.flushOnLeave();
    assert.equal(posts.length, 1);
    assert.equal(queue.size, 0);
    assert.equal(timers.length, 1);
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

  test('never throws, even when sending fails', async () => {
    const queue = new BrowserEventQueue({
      transport: {
        post: () => Promise.reject(new Error('offline')),
        beacon: () => {
          throw new Error('offline');
        },
      },
      setTimer: () => undefined,
      clearTimer: () => undefined,
    });
    assert.doesNotThrow(() => {
      queue.track(languageSwitch);
      queue.flush();
      queue.track(languageSwitch);
      queue.flushOnLeave();
    });
    await new Promise((resolve) => setImmediate(resolve));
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

  test('forwards the fields of the page as they are: Norse-API checks them and leaves out a bad event', () => {
    const odd = fromPage({ clientTs: 'yesterday', locale: 'x-default' });
    const result = interactionEvents({ events: [odd] }, context);
    assert.ok('events' in result);
    assert.equal(result.events[0].clientTs, 'yesterday');
    assert.equal(result.events[0].locale, 'x-default');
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

  test('refuses an unknown event, naming its position', () => {
    for (const event of ['page_view', 'search', undefined]) {
      const result = interactionEvents(
        { events: [fromPage(), { event }] },
        context,
      );
      assert.ok('error' in result);
      assert.match(result.error, /^events\[1\]\.event: /);
    }
    const result = interactionEvents({ events: [null] }, context);
    assert.ok('error' in result);
    assert.match(result.error, /^events\[0\]: /);
  });

  test('knows every browser event of the contract', () => {
    assert.equal(BROWSER_EVENT_NAMES.size, 16);
    assert.equal(BROWSER_EVENT_NAMES.has('visit_link'), true);
  });

  test('forwards visit_link without the visitor’s coordinates: it has no place', () => {
    const result = interactionEvents(
      {
        events: [
          fromPage({
            event: 'visit_link',
            destinationLanguage: undefined,
            visitorId: '019b4b5c-1a2b-7c3d-8e4f-5a6b7c8d9e10',
            isNewVisitor: true,
          }),
        ],
      },
      context,
    );
    assert.ok('events' in result);
    const [event] = result.events as Sent[];
    assert.equal(event.visitorId, '019b4b5c-1a2b-7c3d-8e4f-5a6b7c8d9e10');
    assert.equal(event.sessionId, SESSION);
    assert.equal('userCoordinates' in event, false);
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

test('analyticsLocale keeps a script, so browser events match the search locale', () => {
  assert.equal(analyticsLocale('zh-Hant'), 'zh-hant');
  assert.equal(analyticsLocale('es'), 'es');
});
