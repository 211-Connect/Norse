import { PRELOAD_CLICK_SCRIPT } from './preload-click';

/**
 * Server-rendered inline script that records clicks on opted-in buttons
 * before hydration. Render it in <head> so it runs before the user can click.
 */
export function PreloadClickScript({ nonce }: { nonce?: string }) {
  return (
    <script
      id="preload-click-script"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: PRELOAD_CLICK_SCRIPT }}
    />
  );
}
