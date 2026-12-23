import { v7 as uuidv7 } from 'uuid';

import {
  type BrowserEventInput,
  INTERACTIONS_MAX_EVENTS,
  INTERACTIONS_PATH,
  type QueuedBrowserEvent,
} from '@/lib/analytics-events/browser-events';
import { analyticsLocale } from '@/lib/analytics-events/locale';

import { withOptionalCustomBasePath } from './utils';

/** A batch goes this long after the first event waiting in it... */
export const FLUSH_INTERVAL_MS = 5_000;
/** ...or at once when this many are waiting, so the queue never holds more. */
export const FLUSH_AT_EVENTS = 20;

type Transport = {
  /** A normal send; its result is ignored. */
  post: (body: string) => void;
  /** A send that survives the page being left; false when the browser refused it. */
  beacon: (body: string) => boolean;
};

type QueueDeps = {
  transport: Transport;
  now?: () => Date;
  makeId?: () => string;
  locale?: () => string;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
};

/**
 * The page's queue of browser events (docs/analytics-events.md, "Browser events"). Each event gets its
 * `eventId`, `clientTs` and `locale` when it happens. It starts on hold: events tracked before the queue is
 * switched on (effects of the first render run before the setup's) wait, at most `FLUSH_AT_EVENTS` of them,
 * and go once `resume()` is called; `discard()` drops them when browser events are off. Running, it sends a
 * batch every `FLUSH_INTERVAL_MS` or at `FLUSH_AT_EVENTS`, and with `sendBeacon` when the page is hidden or
 * left. Never retried: a repeat would be stored twice, since Norse-API stamps `ts` on arrival. Never throws.
 */
export function createBrowserEventQueue({
  transport,
  now = () => new Date(),
  makeId = uuidv7,
  locale = () => 'en',
  setTimer = (run, ms) => setTimeout(run, ms),
  clearTimer = (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
}: QueueDeps) {
  const waiting: QueuedBrowserEvent[] = [];
  let timer: unknown;
  let mode: 'held' | 'running' | 'off' = 'held';

  function takeBatch(): string | undefined {
    if (timer !== undefined) {
      clearTimer(timer);
      timer = undefined;
    }
    if (mode !== 'running' || waiting.length === 0) return undefined;
    const events = waiting.splice(0, INTERACTIONS_MAX_EVENTS);
    return JSON.stringify({ events });
  }

  function flush(): void {
    try {
      const body = takeBatch();
      if (body) transport.post(body);
    } catch {
      // Analytics must never break the page.
    }
  }

  /** On `pagehide` / hidden: whatever waits goes with `sendBeacon`, or a keepalive post if refused. */
  function flushOnLeave(): void {
    try {
      const body = takeBatch();
      if (body && !transport.beacon(body)) transport.post(body);
    } catch {
      // Analytics must never break the page.
    }
  }

  function schedule(): void {
    if (waiting.length >= FLUSH_AT_EVENTS) {
      flush();
    } else if (waiting.length > 0 && timer === undefined) {
      timer = setTimer(() => {
        timer = undefined;
        flush();
      }, FLUSH_INTERVAL_MS);
    }
  }

  function track(input: BrowserEventInput): void {
    try {
      if (mode === 'off') return;
      waiting.push({
        ...input,
        eventId: makeId(),
        eventVersion: 1,
        clientTs: now().toISOString(),
        locale: analyticsLocale(locale()),
      });
      if (mode === 'held') {
        if (waiting.length > FLUSH_AT_EVENTS) waiting.shift();
        return;
      }
      schedule();
    } catch {
      // Analytics must never break the page.
    }
  }

  /** Browser events are on: send what waited and run. */
  function resume(): void {
    mode = 'running';
    schedule();
  }

  /** Browser events are off: drop what waited and record nothing more. */
  function discard(): void {
    mode = 'off';
    if (timer !== undefined) clearTimer(timer);
    timer = undefined;
    waiting.length = 0;
  }

  return {
    track,
    flush,
    flushOnLeave,
    resume,
    discard,
    size: () => waiting.length,
  };
}

type BrowserEventQueue = ReturnType<typeof createBrowserEventQueue>;

let queue: BrowserEventQueue | undefined;

function browserTransport(): Transport {
  const url = withOptionalCustomBasePath(INTERACTIONS_PATH);
  return {
    post: (body) => {
      fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        // Lets a batch finish when the page navigates away mid-send.
        keepalive: true,
        credentials: 'same-origin',
      }).catch(() => undefined);
    },
    beacon: (body) =>
      typeof navigator.sendBeacon === 'function' &&
      navigator.sendBeacon(url, new Blob([body], { type: 'application/json' })),
  };
}

/** The page's one queue, made on first use in the browser. */
function pageQueue(): BrowserEventQueue | undefined {
  if (typeof window === 'undefined') return undefined;
  queue ??= createBrowserEventQueue({
    transport: browserTransport(),
    locale: () => document.documentElement.lang || 'en',
  });
  return queue;
}

/**
 * `BrowserEventsSetup` calls it once the page is mounted, with `ANALYTICS_V2_BROWSER_EVENTS`: on, the
 * queue sends what waited and listens for the page being hidden or left; off, it drops what waited and
 * records nothing more. Returns a cleanup that sends what waits.
 */
export function startBrowserEvents(enabled: boolean): () => void {
  const active = pageQueue();
  if (!active) return () => undefined;
  if (!enabled) {
    active.discard();
    return () => undefined;
  }
  active.resume();
  const onHidden = () => {
    if (document.visibilityState === 'hidden') active.flushOnLeave();
  };
  const onPageHide = () => active.flushOnLeave();
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('pagehide', onPageHide);
  return () => {
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('pagehide', onPageHide);
    active.flush();
  };
}

/**
 * Records a browser event for AnalyticsV2. Call it next to `trackEvent` (Umami), which stays as it is.
 * Does nothing on the server or while browser events are off. Never throws.
 */
export function trackBrowserEvent(event: BrowserEventInput): void {
  pageQueue()?.track(event);
}
