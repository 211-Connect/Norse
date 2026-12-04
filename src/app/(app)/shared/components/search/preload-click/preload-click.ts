/**
 * Clicks on the search triggers that land before React hydrates.
 *
 * On a slow connection the server HTML is on screen long before the page's
 * JavaScript arrives, and a click on a not-yet-hydrated button does nothing.
 * `PreloadClickScript` (an inline script in <head>) remembers such a click by
 * marking the button with `PRELOAD_CLICK_PENDING_ATTR`; once the component
 * mounts, `usePreloadClick` finds the mark and runs the click handler itself.
 * See docs/search.md ("Clicks before the page has loaded").
 */

/** Opts a button in: the inline script records clicks on it until it is ready. */
export const PRELOAD_CLICK_ATTR = 'data-preload-click';
/** Set by the inline script on the button clicked before hydration. */
export const PRELOAD_CLICK_PENDING_ATTR = 'data-preload-click-pending';
/** Set by `usePreloadClick` once React handles clicks on the button itself. */
export const PRELOAD_CLICK_READY_ATTR = 'data-preload-click-ready';

/**
 * Props for a button that opts in. `suppressHydrationWarning` because the
 * inline script may add `aria-busy` and the pending mark before hydration.
 */
export const preloadClickButtonProps = {
  [PRELOAD_CLICK_ATTR]: '',
  suppressHydrationWarning: true,
} as const;

/** Tailwind classes giving the pending button a "loading" look. */
export const PRELOAD_CLICK_PENDING_CLASSES =
  'data-[preload-click-pending]:animate-pulse data-[preload-click-pending]:cursor-progress';

/**
 * Plain ES5 so it runs in any browser, before any bundle. Only the latest
 * click stays pending; a button marked ready is left to React.
 */
export const PRELOAD_CLICK_SCRIPT = `(function(){var d=document,P='${PRELOAD_CLICK_PENDING_ATTR}';d.addEventListener('click',function(e){var t=e.target;if(!t||!t.closest)return;var b=t.closest('[${PRELOAD_CLICK_ATTR}]');if(!b||b.hasAttribute('${PRELOAD_CLICK_READY_ATTR}'))return;var o=d.querySelectorAll('['+P+']');for(var i=0;i<o.length;i++){o[i].removeAttribute(P);o[i].removeAttribute('aria-busy');}b.setAttribute(P,'');b.setAttribute('aria-busy','true');},true);})();`;
