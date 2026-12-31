import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

import { type Page, type TestInfo, expect, test } from '@playwright/test';

import {
  BROWSER_EVENT_REPEAT_WAIT_MS,
  BROWSER_EVENT_TIMEOUT_MS,
  STORED_EVENT_REPEAT_WAIT_MS,
  STORED_EVENT_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from '../timeouts';

/**
 * One user action in an Analytics V2 scenario, with what the page showed.
 * Server events (search, resource_fetch) are not visible in the browser: they
 * are checked afterwards in the analytics DB or the queue, matched on
 * `sessionId` and the step times. Browser events (M2) are also caught as the
 * page posts them (`BrowserEventCapture`) and matched by `eventId`.
 */
export type AnalyticsStep = {
  /** What was done, e.g. `search`, `next_page`, `open_result`. */
  action: string;
  startedAt: string;
  endedAt: string;
  /** The page URL after the action. */
  url: string;
  /** serviceAtLocationIds of the result cards on screen, in order. */
  resultIds?: string[];
  /** The result card that was clicked, with its 1-based rank on the page. */
  clicked?: { serviceAtLocationId: string; rank: number };
  /** What the step should produce, in words, for whoever checks the log. */
  expect: string;
};

export type AnalyticsScenarioRecord = {
  scenario: string;
  title: string;
  tenant: string;
  baseURL: string | undefined;
  /** The `session-id` cookie: every event of the scenario should carry it. */
  sessionId: string | null;
  startedAt: string;
  endedAt: string;
  steps: AnalyticsStep[];
  /** The browser events the page posted to Norse (M2), in the order sent. */
  browserEvents: CapturedBrowserEvent[];
};

/** The visitor's session cookie (`SESSION_ID` in src/app/(app)/shared/lib/constants.ts). */
const SESSION_ID = 'session-id';

/**
 * Ends the visitor's session but keeps the browser: the next page load gets a
 * new `session-id`, and `localStorage` stays, as when someone comes back later.
 */
export async function endSession(page: Page): Promise<void> {
  await page.context().clearCookies({ name: SESSION_ID });
}

/** The `session-id` cookie of the page's browser context, or null. */
export async function getSessionId(page: Page): Promise<string | null> {
  const cookies = await page.context().cookies();
  return cookies.find((c) => c.name === SESSION_ID)?.value ?? null;
}

/**
 * The local analytics database (Norse-API `compose.yaml`, project
 * `norse-api-analytics`), read with `psql` inside its container, so the host
 * needs only Docker. Override with `E2E_ANALYTICS_DB_CONTAINER`,
 * `E2E_ANALYTICS_DB_USER` and `E2E_ANALYTICS_DB_PASSWORD`.
 */
const ANALYTICS_DB = {
  container:
    process.env.E2E_ANALYTICS_DB_CONTAINER ??
    'norse-api-analytics-analytics-db-1',
  user: process.env.E2E_ANALYTICS_DB_USER ?? 'analytics_admin',
  password: process.env.E2E_ANALYTICS_DB_PASSWORD ?? 'analytics',
  database: 'analytics',
};

/**
 * `E2E_ANALYTICS_DB=off`: do not read the analytics DB, for a deployed site
 * whose DB this machine cannot reach. The flows still run, check what the page
 * sent and save their records; compare those with the DB by hand afterwards.
 */
export const isAnalyticsDbOff = process.env.E2E_ANALYTICS_DB === 'off';

/**
 * Ends a test whose flow is done and only its DB checks are left, as skipped,
 * when the DB is off: a pass would claim checks that did not run.
 */
export function skipDbChecksWhenOff(): void {
  test.skip(
    isAnalyticsDbOff,
    'Flow done and recorded; DB checks are off (E2E_ANALYTICS_DB=off)',
  );
}

/** A row of an analytics event table, columns as stored (snake_case). */
export type StoredRow = Record<string, unknown>;
/** A row of `analytics.search_events`. */
export type StoredSearchRow = StoredRow;

/** A row of `analytics.resource_fetch_events`. */
export type StoredResourceFetchRow = StoredRow;

/** The analytics event tables the scenarios read. */
export type AnalyticsTable =
  'search_events' | 'resource_interaction_events' | 'ui_events' | 'visit_links';

/**
 * The `analytics.search_events` rows of a session, oldest first. They are
 * there only once the analytics writer has stored the queued events, so poll.
 */
export async function getStoredSearchRows(
  sessionId: string,
): Promise<StoredSearchRow[]> {
  return sessionRows('search_events', sessionId);
}

/** The `analytics.resource_fetch_events` rows of a session, oldest first. Poll, as above. */
export async function getStoredResourceFetchRows(
  sessionId: string,
): Promise<StoredResourceFetchRow[]> {
  return sessionRows('resource_fetch_events', sessionId);
}

async function sessionRows(
  table: 'search_events' | 'resource_fetch_events',
  sessionId: string,
): Promise<StoredRow[]> {
  // Goes into the SQL text: a session id is a hex string, nothing else passes.
  if (!/^[\w-]+$/.test(sessionId)) {
    throw new Error(`Unexpected session id: ${sessionId}`);
  }
  return queryRows(
    `SELECT coalesce(json_agg(e ORDER BY ts), '[]') FROM analytics.${table} e WHERE session_id = '${sessionId}'`,
  );
}

/**
 * The rows of `table` with these event ids (the `eventId`s the page made),
 * in no particular order. Poll: the writer stores them a few seconds later.
 */
export async function getStoredRowsByEventIds(
  table: AnalyticsTable,
  eventIds: string[],
): Promise<StoredRow[]> {
  if (eventIds.length === 0) return [];
  // Goes into the SQL text: only the known tables pass.
  if (
    ![
      'search_events',
      'resource_interaction_events',
      'ui_events',
      'visit_links',
    ].includes(table)
  ) {
    throw new Error(`Unexpected table: ${table}`);
  }
  // Goes into the SQL text: only UUIDs pass.
  for (const id of eventIds) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      throw new Error(`Unexpected event id: ${id}`);
    }
  }
  const ids = eventIds.map((id) => `'${id}'`).join(', ');
  return queryRows(
    `SELECT coalesce(json_agg(e), '[]') FROM analytics.${table} e WHERE event_id IN (${ids})`,
  );
}

/** Runs one `SELECT json_agg(...)` in the local analytics DB and parses it. */
async function queryRows(sql: string): Promise<StoredRow[]> {
  const { stdout } = await promisify(execFile)(
    'docker',
    [
      'exec',
      '-e',
      `PGPASSWORD=${ANALYTICS_DB.password}`,
      ANALYTICS_DB.container,
      'psql',
      '-U',
      ANALYTICS_DB.user,
      '-d',
      ANALYTICS_DB.database,
      '-At',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      sql,
    ],
    { maxBuffer: 16 * 1024 * 1024 },
  );
  return JSON.parse(stdout.trim() || '[]') as StoredRow[];
}

/** Norse's browser events route (`INTERACTIONS_PATH` in src/lib/analytics-events/browser-events.ts). */
const INTERACTIONS_PATH = '/api/analytics/interactions';
/** Set on the route's answer while `ANALYTICS_V2_BROWSER_EVENTS` is off. */
const INTERACTIONS_OFF_HEADER = 'x-analytics-off';

/** A browser event as the page posted it (`QueuedBrowserEvent` in Norse). */
export type CapturedBrowserEvent = Record<string, unknown> & {
  event: string;
  eventId: string;
};

/** Name of the binding the page calls with each `sendBeacon` body it sends to the route. */
const BEACON_BINDING = '__analyticsV2Beacon';

/**
 * Collects the browser events a page posts to `/api/analytics/interactions`,
 * so a test can check what the page sent before checking what Norse-API
 * stored. A fetch is read from its request body; a `sendBeacon` body is a
 * Blob, which the browser may not report with the request, so `start()` also
 * wraps `navigator.sendBeacon` to hand its text over. An event seen both ways
 * counts once (by `eventId`).
 */
export class BrowserEventCapture {
  readonly events: CapturedBrowserEvent[] = [];
  /** True once the route answered that browser events are off. */
  private off = false;

  constructor(private readonly page: Page) {
    page.on('request', (request) => {
      if (request.method() !== 'POST' || !isInteractionsUrl(request.url())) {
        return;
      }
      const body = request.postDataBuffer();
      if (body) this.add(body.toString('utf8'));
    });
    page.on('response', (response) => {
      if (
        isInteractionsUrl(response.url()) &&
        response.headers()[INTERACTIONS_OFF_HEADER] === '1'
      ) {
        this.off = true;
      }
    });
  }

  /** Hooks `sendBeacon` in every document the page loads from now on. */
  async start(): Promise<void> {
    await this.page.exposeBinding(BEACON_BINDING, (_source, body: string) =>
      this.add(body),
    );
    await this.page.addInitScript(
      ({ binding, path }) => {
        const send = navigator.sendBeacon?.bind(navigator);
        if (!send) return;
        navigator.sendBeacon = (url, data) => {
          if (String(url).endsWith(path) && data instanceof Blob) {
            const report = (window as unknown as Record<string, unknown>)[
              binding
            ] as ((body: string) => void) | undefined;
            void data.text().then((text) => report?.(text));
          }
          return send(url, data);
        };
      },
      { binding: BEACON_BINDING, path: INTERACTIONS_PATH },
    );
  }

  private add(body: string): void {
    try {
      const parsed = JSON.parse(body) as { events?: CapturedBrowserEvent[] };
      if (!Array.isArray(parsed.events)) return;
      for (const event of parsed.events) {
        if (!this.events.some((e) => e.eventId === event.eventId)) {
          this.events.push(event);
        }
      }
    } catch {
      // Not a batch: the route answers 400, nothing to record.
    }
  }

  /** The sent events named `event` that pass `match`, oldest first. */
  find(
    event: string,
    match: (e: CapturedBrowserEvent) => boolean = () => true,
  ): CapturedBrowserEvent[] {
    return this.events.filter((e) => e.event === event && match(e));
  }

  /**
   * Waits until the page has sent exactly one `event` that passes `match`,
   * and returns it: one user action is one event.
   */
  async one(
    event: string,
    match: (e: CapturedBrowserEvent) => boolean = () => true,
    timeout = BROWSER_EVENT_TIMEOUT_MS,
  ): Promise<CapturedBrowserEvent> {
    await expect
      .poll(() => this.find(event, match).length, {
        timeout,
        message: this.off
          ? `No ${event}: the interactions route answered x-analytics-off (set ANALYTICS_V2_BROWSER_EVENTS=true in Norse)`
          : `The page sent no ${event} to ${INTERACTIONS_PATH}`,
      })
      .toBeGreaterThan(0);
    // A repeat of the same action would come in the same batch; give a beacon
    // sent next to it a moment to arrive as well.
    await this.page.waitForTimeout(BROWSER_EVENT_REPEAT_WAIT_MS);
    const found = this.find(event, match);
    expect(found, `More than one ${event} for one action`).toHaveLength(1);
    return found[0];
  }
}

function isInteractionsUrl(url: string): boolean {
  return new URL(url).pathname.endsWith(INTERACTIONS_PATH);
}

/**
 * Runs `click` so that the click does its own work (analytics included) but
 * does not follow the link: `tel:`, `mailto:`, other sites and new tabs would leave or
 * hide the page under test. A capture listener on `window` runs before React's
 * handlers and only calls `preventDefault`, which Next's `Link` respects.
 */
export async function keepNextClickOnPage(
  page: Page,
  click: () => Promise<void>,
): Promise<void> {
  await page.evaluate(() => {
    const keep = (event: Event) => event.preventDefault();
    (window as unknown as { __keepClick?: typeof keep }).__keepClick = keep;
    window.addEventListener('click', keep, { capture: true, once: true });
  });
  try {
    await click();
  } finally {
    // The click may have failed before it happened: never let the listener
    // swallow a later, unrelated click. Gone already when the page navigated.
    await page
      .evaluate(() => {
        const w = window as unknown as { __keepClick?: (e: Event) => void };
        if (w.__keepClick) {
          window.removeEventListener('click', w.__keepClick, { capture: true });
          delete w.__keepClick;
        }
      })
      .catch(() => undefined);
  }
}

/** camelCase event field → its column in the browser event tables. */
const BROWSER_EVENT_COLUMNS: Record<string, string> = {
  serviceAtLocationId: 'service_at_location_id',
  searchId: 'search_id',
  rank: 'rank',
  entry: 'entry',
  placement: 'placement',
  favoriteListId: 'favorite_list_id',
  destinationLanguage: 'destination_language',
  calloutType: 'callout_type',
  title: 'title',
  locale: 'locale',
};

/**
 * Waits until the analytics DB holds `events` (by `eventId`) in `table` and
 * checks every row against what the page sent: the same event and fields,
 * the session cookie's `sessionId`, `surface: website`, event version 1.
 */
export async function expectBrowserEventsStored(
  table: Exclude<AnalyticsTable, 'search_events' | 'visit_links'>,
  events: CapturedBrowserEvent[],
  sessionId: string,
  timeout = STORED_EVENT_TIMEOUT_MS,
): Promise<StoredRow[]> {
  if (isAnalyticsDbOff) return [];
  const ids = events.map((e) => e.eventId);
  let rows: StoredRow[] = [];
  await expect
    .poll(
      async () => {
        rows = await getStoredRowsByEventIds(table, ids);
        return rows.length;
      },
      {
        timeout,
        message: `Not every browser event is in analytics.${table}: is the analytics writer running?`,
      },
    )
    .toBe(ids.length);
  for (const sent of events) {
    const row = rows.find((r) => r.event_id === sent.eventId);
    expect(row, `No row for ${sent.event} ${sent.eventId}`).toBeTruthy();
    const label = `${sent.event} ${sent.eventId}`;
    expect(row!.event, label).toBe(sent.event);
    expect(row!.session_id, label).toBe(sessionId);
    expect(row!.surface, label).toBe('website');
    expect(row!.event_version, label).toBe(1);
    for (const [field, column] of Object.entries(BROWSER_EVENT_COLUMNS)) {
      if (!(column in row!)) {
        // Each table has only its own events' fields; one the page did send
        // must have a column, or it would go unchecked.
        expect(
          sent[field] ?? null,
          `${label}: analytics.${table} has no column ${column}`,
        ).toBeNull();
        continue;
      }
      expect(row![column], `${label}: ${column}`).toEqual(sent[field] ?? null);
    }
  }
  return rows;
}

/**
 * Checks the stored `visit_link` of each visit of one browser: its own session,
 * `is_new_visitor` as sent, and one `visitor_hash` for all of them, a hash and
 * never the raw `visitorId`. Without a valid `ANALYTICS_VISITOR_HMAC_KEY`,
 * Norse-API leaves every visit_link out, with only a warning when it starts.
 */
export async function expectVisitLinksStored(
  visits: { link: CapturedBrowserEvent; sessionId: string }[],
  timeout = STORED_EVENT_TIMEOUT_MS,
): Promise<void> {
  if (isAnalyticsDbOff) return;
  const ids = visits.map((visit) => visit.link.eventId);
  let rows: StoredRow[] = [];
  await expect
    .poll(
      async () => {
        rows = await getStoredRowsByEventIds('visit_links', ids);
        return rows.length;
      },
      {
        timeout,
        message:
          'Not every visit_link is in analytics.visit_links: is ANALYTICS_VISITOR_HMAC_KEY set in Norse-API, as <version>:<hex> without quotes?',
      },
    )
    .toBe(ids.length);
  for (const { link, sessionId } of visits) {
    const row = rows.find((r) => r.event_id === link.eventId);
    expect(row).toMatchObject({
      session_id: sessionId,
      is_new_visitor: link.isNewVisitor,
      surface: 'website',
      event_version: 1,
    });
    expect(row?.visitor_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(String(link.visitorId));
  }
  expect(
    new Set(rows.map((row) => row.visitor_hash)).size,
    'One browser has more than one visitor_hash',
  ).toBe(1);
}

/**
 * Waits until `read` gives `count` rows, then a little longer, and checks that
 * there are still exactly `count`: one action is one event, neither lost nor
 * recorded twice.
 */
async function exactlyStored(
  read: () => Promise<StoredRow[]>,
  count: number,
  what: string,
  timeout: number,
): Promise<StoredRow[]> {
  await expect
    .poll(async () => (await read()).length, {
      timeout,
      message: `Fewer than ${count} ${what} stored: is the analytics writer running?`,
    })
    .toBeGreaterThanOrEqual(count);
  await new Promise((resolve) =>
    setTimeout(resolve, STORED_EVENT_REPEAT_WAIT_MS),
  );
  const rows = await read();
  expect(rows, `Not exactly ${count} ${what} stored`).toHaveLength(count);
  return rows;
}

/**
 * Checks that the session has exactly one stored `search` per entry of
 * `shown`, in that order, each with the result ids that were on screen, and
 * returns the rows. A search may be answered by Norse-API or, when it joined
 * the same search of another session, by Norse (ISS-2955): the row must then
 * name the search its results came from. `pages`: the results page of each
 * search, when not all are page 1.
 */
export async function expectSearchesStored(
  sessionId: string,
  shown: string[][],
  {
    pages = shown.map(() => 1),
    timeout = STORED_EVENT_TIMEOUT_MS,
  }: { pages?: number[]; timeout?: number } = {},
): Promise<StoredSearchRow[]> {
  skipDbChecksWhenOff();
  const rows = await exactlyStored(
    () => getStoredSearchRows(sessionId),
    shown.length,
    `search events of session ${sessionId}`,
    timeout,
  );
  rows.forEach((row, i) => {
    const label = `search ${i + 1} (${String(row.search_id)})`;
    expect(row.surface, label).toBe('website');
    expect(row.event_version, label).toBe(1);
    expect(row.page, label).toBe(pages[i]);
    expect(row.results, `${label}: results on screen`).toEqual(shown[i]);
    if (row.served_from === 'norse_cache') {
      expect(row.results_from_search_id, label).toBeTruthy();
      expect(row.results_from_search_id, label).not.toBe(row.search_id);
    } else {
      expect(row.served_from, label).toBe('norse_api');
      expect(row.request_id, label).toBe(row.search_id);
      expect(row.results_from_search_id, label).toBeNull();
    }
  });
  return rows;
}

/** Checks that the session has exactly one stored `resource_fetch`, with these columns. */
export async function expectResourceFetchStored(
  sessionId: string,
  expected: {
    outcome: 'found' | 'not_found';
    service_at_location_id: string;
    search_id: string | null;
    rank: number | null;
    entry: 'search_card' | 'topic_card' | 'deep_link';
  },
  timeout = STORED_EVENT_TIMEOUT_MS,
): Promise<StoredResourceFetchRow | undefined> {
  if (isAnalyticsDbOff) return undefined;
  const [row] = await exactlyStored(
    () => getStoredResourceFetchRows(sessionId),
    1,
    `resource_fetch events of session ${sessionId}`,
    timeout,
  );
  expect(row).toMatchObject({
    ...expected,
    surface: 'website',
    event_version: 1,
  });
  return row;
}

/** Directory, under the Playwright output dir, that holds one JSON per scenario. */
export const ANALYTICS_RECORD_DIR = 'analytics-v2';

/** The serviceAtLocationId at the end of a resource link (`…/search/<id>`). */
function idFromResourceHref(href: string | null): string | null {
  if (!href) return null;
  const last = new URL(href, 'http://x').pathname
    .replace(/\/+$/, '')
    .split('/')
    .at(-1);
  return last || null;
}

/**
 * serviceAtLocationIds of the result cards on screen, in rank order; empty
 * when the search found nothing (still a search event, with resultCount 0).
 * Call after the results page has settled.
 */
export async function getResultIds(page: Page): Promise<string[]> {
  await expect(page.locator('#result-total')).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  const links = page.getByTestId('resource-link');
  const hrefs = await links.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('href')),
  );
  return hrefs
    .map(idFromResourceHref)
    .filter((id): id is string => id !== null);
}

/**
 * Records the steps of one scenario and writes them to
 * `<outputDir>/analytics-v2/<scenario>.json` when the test ends (pass or fail).
 */
export class AnalyticsRecorder {
  private readonly steps: AnalyticsStep[] = [];
  private readonly startedAt = new Date().toISOString();
  /** The browser events the page sends while the scenario runs. */
  readonly browser: BrowserEventCapture;

  constructor(
    private readonly page: Page,
    private readonly testInfo: TestInfo,
    private readonly scenario: string,
    private readonly tenant: string,
  ) {
    this.browser = new BrowserEventCapture(page);
  }

  /** The result ids on screen after each step that recorded them, in order. */
  shownResults(): string[][] {
    return this.steps.flatMap((step) =>
      step.resultIds ? [step.resultIds] : [],
    );
  }

  /** Call before the scenario's first page load: hooks the page's beacons. */
  async start(): Promise<void> {
    await this.browser.start();
  }

  /**
   * Runs `action` as a named step and records it. With `results`, the result
   * ids on screen after the action are recorded too.
   */
  async step<T>(
    action: string,
    expectText: string,
    run: () => Promise<T>,
    options: {
      results?: boolean;
      clicked?: () => AnalyticsStep['clicked'];
    } = {},
  ): Promise<T> {
    const startedAt = new Date().toISOString();
    const value = await run();
    const resultIds = options.results
      ? await getResultIds(this.page)
      : undefined;
    this.steps.push({
      action,
      startedAt,
      endedAt: new Date().toISOString(),
      url: this.page.url(),
      ...(resultIds ? { resultIds } : {}),
      ...(options.clicked ? { clicked: options.clicked() } : {}),
      expect: expectText,
    });
    return value;
  }

  async save(): Promise<string> {
    const record: AnalyticsScenarioRecord = {
      scenario: this.scenario,
      title: this.testInfo.title,
      tenant: this.tenant,
      baseURL: this.testInfo.project.use.baseURL,
      sessionId: await getSessionId(this.page),
      startedAt: this.startedAt,
      endedAt: new Date().toISOString(),
      steps: this.steps,
      browserEvents: this.browser.events,
    };
    const dir = path.join(
      this.testInfo.project.outputDir,
      ANALYTICS_RECORD_DIR,
    );
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${this.scenario}.json`);
    const body = JSON.stringify(record, null, 2);
    await writeFile(file, body);
    await this.testInfo.attach(`${this.scenario}.json`, {
      body,
      contentType: 'application/json',
    });
    return file;
  }
}
