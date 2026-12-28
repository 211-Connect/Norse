import { validate } from 'uuid';
import z from 'zod';

import {
  BROWSER_EVENT_NAMES,
  type BrowserEventName,
  type ForwardedBrowserEvent,
  INTERACTIONS_MAX_EVENTS,
} from './browser-events';

/** The `session-id` cookie as the proxy mints it (docs/session-id.md); anything else is not a visitor. */
const SESSION_ID_PATTERN = /^[0-9a-f]{32}$/;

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

/**
 * The outline of the request body: 1 to `INTERACTIONS_MAX_EVENTS` objects with a known browser `event`.
 * Only the outline: each event's fields are checked by Norse-API, which leaves out a bad event and keeps
 * the rest of the batch (docs/analytics-events.md).
 */
const bodySchema = z.object({
  events: z
    .array(
      z.looseObject({
        event: z.enum([...BROWSER_EVENT_NAMES] as [
          BrowserEventName,
          ...BrowserEventName[],
        ]),
      }),
    )
    .min(1)
    .max(INTERACTIONS_MAX_EVENTS),
});

/** Browser events are on only where `ANALYTICS_V2_BROWSER_EVENTS=true` (docs/analytics-events.md). */
export function browserEventsEnabled(): boolean {
  return process.env.ANALYTICS_V2_BROWSER_EVENTS === 'true';
}

export const isSessionId = (value: string | undefined): value is string =>
  value !== undefined && SESSION_ID_PATTERN.test(value);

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
  { events: ForwardedBrowserEvent[] } | { error: string };

/** `events[1].event` for a zod issue path. */
const pathOf = (path: PropertyKey[]) =>
  path
    .map((key) => (typeof key === 'number' ? `[${key}]` : `.${String(key)}`))
    .join('')
    .replace(/^\./, '') || 'body';

/**
 * The request body (`{ "events": [...] }`) as the events to post to Norse-API, or why it is refused (the
 * first problem of its outline, `bodySchema`). Each event gets the visitor's session, tenant, website and
 * `surface: website` (the widget runs no Norse code, so every browser event is from a Norse page), and
 * `userCoordinates`, which Norse-API turns into `userPlace`.
 */
export function interactionEvents(
  body: unknown,
  context: InteractionsContext,
): InteractionEvents {
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    return { error: `${pathOf(issue.path)}: ${issue.message}` };
  }

  // A free-text CMS field; the contract wants a UUID, and an event with a bad one would be left out.
  const websiteId = validate(context.websiteId ?? '')
    ? context.websiteId
    : undefined;

  return {
    events: parsed.data.events.map((event) => {
      const own: Record<string, unknown> = { ...event };
      for (const name of SERVER_FIELDS) delete own[name];
      // The outline is checked here; Norse-API checks the rest of each event's shape.
      return {
        ...(own as unknown as ForwardedBrowserEvent),
        tenantId: context.tenantId,
        sessionId: context.sessionId,
        surface: 'website',
        ...(websiteId && { websiteId }),
        // A visit link has no place: its coordinates would only be dropped by Norse-API.
        ...(context.userCoordinates &&
          event.event !== 'visit_link' && {
            userCoordinates: context.userCoordinates,
          }),
      };
    }),
  };
}
