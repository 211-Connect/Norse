import { v7 as uuidv7 } from 'uuid';

import type { BrowserEventInput } from '@/lib/analytics-events/browser-events';
import { isSessionId } from '@/lib/analytics-events/session-id';

/** The browser's id for `visit_link` (ISS-3178), kept across sessions. */
export const VISITOR_ID_KEY = 'analytics-visitor-id';
/** The session the last `visit_link` was sent for, so it goes once per session across tabs. */
export const LINKED_SESSION_KEY = 'analytics-visit-linked-session';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * The `visit_link` to send for this session, or `null` when it was sent already, the session is unknown,
 * or storage is unavailable (a blocked or full `localStorage`: then no id could be kept, and a new one
 * each time would count one browser many times). Makes the `visitorId` (UUIDv7) when the browser has none
 * or an unreadable one, and marks the session as linked. Never throws.
 */
export function visitLinkFor(
  sessionId: string | undefined,
  storage: KeyValueStorage | null,
  makeId: () => string = uuidv7,
): Extract<BrowserEventInput, { event: 'visit_link' }> | null {
  if (!storage || !isSessionId(sessionId)) return null;
  try {
    if (storage.getItem(LINKED_SESSION_KEY) === sessionId) return null;
    const kept = storage.getItem(VISITOR_ID_KEY);
    const isNewVisitor = !kept || !UUID.test(kept);
    const visitorId = isNewVisitor ? makeId() : kept;
    // The session first: if keeping the id then fails, the next session starts over as new, rather
    // than sending an id the server never saw as known.
    storage.setItem(LINKED_SESSION_KEY, sessionId);
    if (isNewVisitor) storage.setItem(VISITOR_ID_KEY, visitorId);
    return { event: 'visit_link', visitorId, isNewVisitor };
  } catch {
    return null;
  }
}

/** The page's `localStorage`, or `null` where reading it throws (some privacy settings). */
export function pageStorage(): KeyValueStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
