/**
 * Browser events for AnalyticsV2 (ISS-3172): what only the page sees, sent next to Umami's `trackEvent`,
 * which stays as it is. Shapes follow Norse-API's contract (ISS-3171, `docs/analytics-event-contract.md`,
 * "Browser events"); Norse-API checks them, Norse only checks what it must to forward them. No server
 * imports: the page and the route both use it. See docs/analytics-events.md.
 */

/** Norse-API's `RESOURCE_ENTRIES` for `resource_viewed`. */
export type BrowserEntry =
  'search_card' | 'topic_card' | 'shared' | 'external' | 'direct';

/** Norse-API's `TITLE_MAX_LENGTH` for an alert or highlight title. */
export const BROWSER_TITLE_MAX_LENGTH = 200;

/** A shown title as the contract takes it: cut to 200 characters, `null` when empty. */
export function browserTitle(title: string | null | undefined): string | null {
  const trimmed = title?.trim();
  return trimmed ? trimmed.slice(0, BROWSER_TITLE_MAX_LENGTH) : null;
}

/** Where a listing's control was clicked. */
export type Placement = 'search_card' | 'resource_page';

export type ResourceClickEventName =
  | 'phone_click'
  | 'website_click'
  | 'direction_click'
  | 'email_click'
  | 'website_button_click'
  | 'resource_details_click';

/** The search the listing was shown in, with its 1-based position; `rank` needs `searchId`. */
type FromSearch = { searchId?: string | null; rank?: number | null };

/** What a page passes to `trackBrowserEvent`; the rest is added by the page queue and the route. */
export type BrowserEventInput =
  | ({
      event: 'resource_viewed';
      serviceAtLocationId: string;
      entry: BrowserEntry;
    } & FromSearch)
  | ({
      event: ResourceClickEventName;
      serviceAtLocationId: string;
      placement: Placement;
    } & FromSearch)
  | ({
      event: 'favorite_add_to_list';
      serviceAtLocationId: string;
      placement: Placement;
      favoriteListId: string;
    } & FromSearch)
  | {
      event: 'language_switch';
      /** The language chosen, as `analyticsLocale()` gives it. */
      destinationLanguage: string;
      searchId?: string | null;
    }
  | { event: 'safe_exit_click' | 'sms_click'; searchId?: string | null }
  | { event: 'callout_click'; calloutType: string; searchId?: string | null }
  | {
      event: 'alert_click' | 'highlight_click';
      title?: string | null;
      searchId?: string | null;
    }
  | ({ event: 'search_step'; flowId: string; searchId?: string | null } & (
      | {
          step: 'options_shown';
          scenario: ClarifyScenario;
          optionCodes: string[];
          preselectedCodes: string[];
          visibleOptions: number;
        }
      | {
          step: 'confirmed';
          scenario: ClarifyScenario;
          toggles: number;
          secondsToAnswer: number;
          selectedCodes: string[];
        }
      | {
          step: 'skipped' | 'dismissed';
          scenario: ClarifyScenario;
          toggles: number;
          secondsToAnswer: number;
        }
      | { step: 'query_edited'; scenario: ClarifyScenario }
      | { step: 'prediction_failed'; failureReason: 'timeout' | 'error' }
    ))
  | {
      /** Once per session (ISS-3178): Norse-API stores only an HMAC of `visitorId`. */
      event: 'visit_link';
      /** UUIDv7 kept in `localStorage`. */
      visitorId: string;
      /** The id was made just now: the browser had none. */
      isNewVisitor: boolean;
    };

export type ClarifyScenario = 'clarify_low_info' | 'clarify_multiple_labels';

export type BrowserEventName = BrowserEventInput['event'];

/** Every name the route forwards. */
export const BROWSER_EVENT_NAMES: ReadonlySet<string> =
  new Set<BrowserEventName>([
    'resource_viewed',
    'phone_click',
    'website_click',
    'direction_click',
    'email_click',
    'website_button_click',
    'resource_details_click',
    'favorite_add_to_list',
    'language_switch',
    'safe_exit_click',
    'sms_click',
    'callout_click',
    'alert_click',
    'highlight_click',
    'search_step',
    'visit_link',
  ]);

/** Fields the page queue adds to every event. */
export type QueuedBrowserEvent = BrowserEventInput & {
  /** UUIDv7, made in the page; never sent twice (no retries, docs/analytics-events.md). */
  eventId: string;
  eventVersion: 1;
  /** When it happened, by the browser's clock: only orders browser events within a session. */
  clientTs: string;
  /** The page language, as `analyticsLocale()` gives it. */
  locale: string;
};

/** A browser event as the route posts it to Norse-API: the queued event plus what the route sets. */
export type ForwardedBrowserEvent = QueuedBrowserEvent & {
  tenantId: string;
  sessionId: string;
  surface: 'website';
  websiteId?: string;
  userCoordinates?: [number, number];
};

/** `POST /api/analytics/interactions`, relative to the base path. */
export const INTERACTIONS_PATH = '/api/analytics/interactions';

/** Set to `1` on the route's answer while browser events are off: the page queue then stops. */
export const INTERACTIONS_OFF_HEADER = 'x-analytics-off';

/** Most events in one request: Norse-API's ingest takes at most 50. */
export const INTERACTIONS_MAX_EVENTS = 50;

/** Largest request body the route reads. */
export const INTERACTIONS_MAX_BYTES = 64 * 1024;
