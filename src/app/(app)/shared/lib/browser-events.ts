import { v7 as uuidv7 } from 'uuid';

import {
  type BrowserEventInput,
  INTERACTIONS_MAX_EVENTS,
  INTERACTIONS_OFF_HEADER,
  INTERACTIONS_PATH,
  type QueuedBrowserEvent,
} from '@/lib/analytics-events/browser-events';
import { analyticsLocale } from '@/lib/analytics-events/locale';

import { withOptionalCustomBasePath } from './utils';

/** A batch goes this long after the first event waiting in it... */
export const FLUSH_INTERVAL_MS = 5_000;
/** ...or at once when this many are waiting, so the queue never holds more. */
export const FLUSH_AT_EVENTS = 20;

export type Transport = {
  /** A normal send. Resolves to true when the route says browser events are off. */
  post: (body: string) => Promise<boolean>;
  /** A send that survives the page being left; false when the browser refused it. */
  beacon: (body: string) => boolean;
};

export type QueueDeps = {
  transport: Transport;
  now?: () => Date;
  makeId?: () => string;
  /** The page language, e.g. `<html lang>`. */
  locale?: () => string;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
};

/**
 * The page's queue of browser events (docs/analytics-events.md, "Browser events"). Each event gets its
 * `eventId`, `clientTs` and `locale` when it happens. A batch goes `FLUSH_INTERVAL_MS` after the first
 * waiting event or at once at `FLUSH_AT_EVENTS`, and with `sendBeacon` when the page is hidden or left.
 * When the route answers that browser events are off, the queue stops for the rest of the page's life.
 * Never retried: a repeat would be stored twice, since Norse-API stamps `ts` on arrival. Never throws.
 */
export class BrowserEventQueue {
  private readonly waiting: QueuedBrowserEvent[] = [];
  private timer: unknown;
  private stopped = false;

  private readonly transport: Transport;
  private readonly now: () => Date;
  private readonly makeId: () => string;
  private readonly locale: () => string;
  private readonly setTimer: (run: () => void, ms: number) => unknown;
  private readonly clearTimer: (timer: unknown) => void;

  constructor({
    transport,
    now = () => new Date(),
    makeId = uuidv7,
    locale = () => 'en',
    setTimer = (run, ms) => setTimeout(run, ms),
    clearTimer = (timer) =>
      clearTimeout(timer as ReturnType<typeof setTimeout>),
  }: QueueDeps) {
    this.transport = transport;
    this.now = now;
    this.makeId = makeId;
    this.locale = locale;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
  }

  get size(): number {
    return this.waiting.length;
  }

  track(input: BrowserEventInput): void {
    if (this.stopped) return;
    try {
      this.waiting.push({
        ...input,
        eventId: this.makeId(),
        eventVersion: 1,
        clientTs: this.now().toISOString(),
        locale: analyticsLocale(this.locale()),
      });
      if (this.waiting.length >= FLUSH_AT_EVENTS) {
        this.flush();
      } else if (this.timer === undefined) {
        this.timer = this.setTimer(() => {
          this.timer = undefined;
          this.flush();
        }, FLUSH_INTERVAL_MS);
      }
    } catch {
      // Analytics must never break the page.
    }
  }

  flush(): void {
    const body = this.takeBatch();
    if (!body) return;
    try {
      this.transport.post(body).then(
        (off) => {
          if (off) this.stop();
        },
        () => undefined,
      );
    } catch {
      // Analytics must never break the page.
    }
  }

  /** On `pagehide` / hidden: whatever waits goes with `sendBeacon`, or a keepalive post if refused. */
  flushOnLeave(): void {
    const body = this.takeBatch();
    if (!body) return;
    try {
      if (!this.transport.beacon(body)) {
        this.transport.post(body).catch(() => undefined);
      }
    } catch {
      // Analytics must never break the page.
    }
  }

  /** Browser events are off: drop what waits and record nothing more. */
  stop(): void {
    this.stopped = true;
    this.cancelTimer();
    this.waiting.length = 0;
  }

  private takeBatch(): string | undefined {
    this.cancelTimer();
    if (this.waiting.length === 0) return undefined;
    return JSON.stringify({
      events: this.waiting.splice(0, INTERACTIONS_MAX_EVENTS),
    });
  }

  private cancelTimer(): void {
    if (this.timer === undefined) return;
    this.clearTimer(this.timer);
    this.timer = undefined;
  }
}

function browserTransport(): Transport {
  const url = withOptionalCustomBasePath(INTERACTIONS_PATH);
  return {
    post: async (body) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        // Lets a batch finish when the page navigates away mid-send.
        keepalive: true,
        credentials: 'same-origin',
      });
      return response.headers.get(INTERACTIONS_OFF_HEADER) === '1';
    },
    beacon: (body) =>
      typeof navigator.sendBeacon === 'function' &&
      navigator.sendBeacon(url, new Blob([body], { type: 'application/json' })),
  };
}

let pageQueue: BrowserEventQueue | undefined;

/** The page's one queue, made on the first event, with its listeners for the page being hidden or left. */
function queueOfPage(): BrowserEventQueue {
  if (pageQueue) return pageQueue;
  const queue = new BrowserEventQueue({
    transport: browserTransport(),
    locale: () => document.documentElement.lang || 'en',
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') queue.flushOnLeave();
  });
  window.addEventListener('pagehide', () => queue.flushOnLeave());
  pageQueue = queue;
  return queue;
}

/**
 * Records a browser event for AnalyticsV2. Call it next to `trackEvent` (Umami), which stays as it is.
 * Does nothing on the server. Never throws.
 */
export function trackBrowserEvent(event: BrowserEventInput): void {
  if (typeof window === 'undefined') return;
  try {
    queueOfPage().track(event);
  } catch {
    // Analytics must never break the page.
  }
}

/**
 * Records a browser event and sends what waits at once with `sendBeacon`, for a control that leaves the
 * page right away (safe exit), where waiting for `pagehide` could lose it. Never throws.
 */
export function trackBrowserEventNow(event: BrowserEventInput): void {
  if (typeof window === 'undefined') return;
  try {
    const queue = queueOfPage();
    queue.track(event);
    queue.flushOnLeave();
  } catch {
    // Analytics must never break the page.
  }
}
