import type { BrowserEntry } from '@/lib/analytics-events/browser-events';

/** The query parameter the share redirect adds to a resource page (`/share/<code>`). */
export const SHARED_ENTRY_PARAM = 'entry';
export const SHARED_ENTRY_VALUE = 'shared';

export type ResourceViewEntryInput = {
  /** The result card that opened the page, from `nav-from` (docs/nav-from.md). */
  cardEntry?: 'search_card' | 'topic_card' | null;
  /** The page's URL. */
  url: string;
  /** `document.referrer`: the page this document was loaded from, `''` when none. */
  referrer: string;
  /**
   * The URL this document was loaded at (the navigation entry). Differs from `url` after an in-app
   * navigation, when `referrer` still names the page of the first load and says nothing about this one.
   */
  loadedUrl: string | null;
  /**
   * Whether this is the first resource view of the document. A later view of the page it was loaded
   * at (A → B → back to A in the app) keeps the first load's referrer, which is no longer this view's.
   */
  firstView: boolean;
};

const pathOf = (url: string) => {
  try {
    return new URL(url).pathname;
  } catch {
    return null;
  }
};

const originOf = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/**
 * How the visitor reached a resource page, for `resource_viewed` (Norse-API `BROWSER_ENTRIES`): the
 * result card that opened it; `shared` through a share link (the share redirect marks it); `external`
 * when the document was loaded at this page from another site, on its first resource view; else `direct` (typed or bookmarked address, or an in-app
 * link that is not a result card). Umami's `deep_link` is the last three together.
 */
export function resourceViewEntry({
  cardEntry,
  url,
  referrer,
  loadedUrl,
  firstView,
}: ResourceViewEntryInput): BrowserEntry {
  if (cardEntry) return cardEntry;
  try {
    if (
      new URL(url).searchParams.get(SHARED_ENTRY_PARAM) === SHARED_ENTRY_VALUE
    ) {
      return 'shared';
    }
  } catch {
    // An unreadable URL is no share link.
  }
  const loadedHere =
    firstView && loadedUrl !== null && pathOf(loadedUrl) === pathOf(url);
  const referrerOrigin = referrer ? originOf(referrer) : null;
  if (loadedHere && referrerOrigin && referrerOrigin !== originOf(url)) {
    return 'external';
  }
  return 'direct';
}
