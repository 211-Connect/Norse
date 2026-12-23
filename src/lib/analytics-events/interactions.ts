import { validate, version } from 'uuid';

import { BROWSER_EVENT_NAMES, INTERACTIONS_MAX_EVENTS } from './browser-events';

/** The `session-id` cookie as the proxy mints it (docs/session-id.md); anything else is not a visitor. */
const SESSION_ID_PATTERN = /^[0-9a-f]{32}$/;

/** Norse-API's `BROWSER_LOCALE_PATTERN`, for `locale` and `destinationLanguage`. */
const LOCALE_PATTERN = /^[a-z]{2,3}(-[a-z]{4})?$/;

/** RFC 3339 in UTC, years 1970-9999, as `toISOString()` gives it: Norse-API refuses other years. */
const CLIENT_TS_PATTERN =
  /^(19[7-9]\d|[2-9]\d{3})-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/** Norse-API's `TITLE_MAX_LENGTH`: a longer CMS title is cut, not refused. */
const TITLE_MAX_LENGTH = 200;

export const isSessionId = (value: string | undefined): value is string =>
  value !== undefined && SESSION_ID_PATTERN.test(value);

const isUuidV7 = (value: unknown): boolean =>
  typeof value === 'string' && validate(value) && version(value) === 7;

const hasNul = (value: unknown): boolean =>
  typeof value === 'string'
    ? value.includes('\u0000')
    : Array.isArray(value)
      ? value.some(hasNul)
      : typeof value === 'object' && value !== null
        ? Object.values(value).some(hasNul)
        : false;

/**
 * Why Norse-API would refuse this event over a field the page makes, or undefined. Checked here because
 * Norse-API refuses a whole batch for one bad event: a bad one is dropped, the rest go.
 */
function problemOf(event: Record<string, unknown>): string | undefined {
  const { eventId, eventVersion, clientTs, locale, destinationLanguage } =
    event;
  if (!isUuidV7(eventId)) return 'eventId';
  // Made by the page when a query is sent in the AI Classification dialog (ISS-3176); required.
  if (event.event === 'search_step' && !isUuidV7(event.flowId)) return 'flowId';
  if (eventVersion !== 1) return 'eventVersion';
  if (typeof clientTs !== 'string' || !CLIENT_TS_PATTERN.test(clientTs))
    return 'clientTs';
  if (typeof locale !== 'string' || !LOCALE_PATTERN.test(locale))
    return 'locale';
  if (
    destinationLanguage !== undefined &&
    (typeof destinationLanguage !== 'string' ||
      !LOCALE_PATTERN.test(destinationLanguage))
  )
    return 'destinationLanguage';
  if (hasNul(event)) return 'a NUL character';
  return undefined;
}

/**
 * Fields only Norse (here) or Norse-API set. Whatever the page sent for them is dropped, so a page cannot
 * name another session, tenant or place; Norse-API refuses `userPlace` and sets `ts` and `consumerId`.
 */
const SERVER_FIELDS = [
  'tenantId',
  'sessionId',
  'websiteId',
  'surface',
  'ts',
  'consumerId',
  'userPlace',
  'userCoordinates',
] as const;

/** Browser events are on only where `ANALYTICS_V2_BROWSER_EVENTS=true` (docs/analytics-events.md). */
export function browserEventsEnabled(): boolean {
  return process.env.ANALYTICS_V2_BROWSER_EVENTS === 'true';
}

/** What the route knows about the visitor, from the request. */
export type InteractionsContext = {
  tenantId: string;
  /** The `session-id` cookie, already checked with `isSessionId`. */
  sessionId: string;
  /** The tenant's main Umami website. */
  websiteId?: string;
  /** The `user-coords` cookie as `[longitude, latitude]`. */
  userCoordinates?: [number, number];
};

export type InteractionEvents =
  | {
      events: Record<string, unknown>[];
      /** Events left out, each with the field Norse-API would refuse. */
      dropped: { index: number; field: string }[];
    }
  | { error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The request body (`{ "events": [...] }`) as the events to post to Norse-API, or the reason it is
 * refused. The outline is checked here (at most `INTERACTIONS_MAX_EVENTS` objects with a known `event`),
 * and the fields the page makes (`problemOf`): an event that fails them is dropped, not the batch. The rest
 * of each event is checked by Norse-API. Each event gets the visitor's session,
 * tenant, website and `surface: website` (the widget runs no Norse code, so every browser event is from
 * a Norse page), and `userCoordinates`, which Norse-API turns into `userPlace`.
 */
export function interactionEvents(
  body: unknown,
  context: InteractionsContext,
): InteractionEvents {
  const events = isRecord(body) ? body.events : undefined;
  if (
    !Array.isArray(events) ||
    events.length === 0 ||
    events.length > INTERACTIONS_MAX_EVENTS
  ) {
    return {
      error: `events must be an array of 1 to ${INTERACTIONS_MAX_EVENTS} events`,
    };
  }
  const unknown = events.findIndex(
    (event) =>
      !isRecord(event) ||
      typeof event.event !== 'string' ||
      !BROWSER_EVENT_NAMES.has(event.event),
  );
  if (unknown !== -1) {
    return { error: `events[${unknown}].event: not a browser event` };
  }
  // A free-text CMS field; the contract wants a UUID, and one bad field would fail the whole batch.
  const websiteId = validate(context.websiteId ?? '')
    ? context.websiteId
    : undefined;

  const kept: Record<string, unknown>[] = [];
  const dropped: { index: number; field: string }[] = [];
  (events as Record<string, unknown>[]).forEach((event, index) => {
    const field = problemOf(event);
    if (field) {
      dropped.push({ index, field });
      return;
    }
    const own = { ...event };
    for (const name of SERVER_FIELDS) delete own[name];
    if (typeof own.title === 'string' && own.title.length > TITLE_MAX_LENGTH) {
      own.title = own.title.slice(0, TITLE_MAX_LENGTH);
    }
    kept.push({
      ...own,
      tenantId: context.tenantId,
      sessionId: context.sessionId,
      surface: 'website',
      ...(websiteId && { websiteId }),
      ...(context.userCoordinates && {
        userCoordinates: context.userCoordinates,
      }),
    });
  });
  return { events: kept, dropped };
}
