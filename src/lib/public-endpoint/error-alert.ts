import { isTenantUrl } from './share-links';

/** The Discord message for a browser error. Pure. */

export const MAX_ALERT_BODY_BYTES = 32_000;
const MAX_MESSAGE_LENGTH = 1_000;

export interface ErrorAlert {
  message: string | undefined;
  /** The page's address; its query and hash are dropped. */
  url: string | undefined;
  brandName: string | undefined;
  faviconUrl: string | null | undefined;
  hostname: string;
  /** The tenant's hosts: a link to any other site is left out. */
  hosts: ReadonlySet<string>;
}

/** The page without its query, which can hold a search or a location. */
function pageUrl(url: string | undefined, hosts: ReadonlySet<string>) {
  if (!isTenantUrl(url, hosts)) return undefined;
  const { origin, pathname } = new URL(url);
  return `${origin}${pathname}`.slice(0, 1_000);
}

export function errorAlertEmbed({
  message,
  url,
  brandName,
  faviconUrl,
  hostname,
  hosts,
}: ErrorAlert) {
  // In a code block, so links and formatting in the message stay plain text.
  const plain = (message || 'No message provided')
    .slice(0, MAX_MESSAGE_LENGTH)
    .replaceAll('`', "'");
  return {
    title: 'An unhandled error has occurred',
    description: `\`\`\`\n${plain}\n\`\`\``,
    author: {
      name: (brandName || 'Unknown App').slice(0, 200),
      // Discord rejects the whole message when this is not a web address.
      icon_url: /^https?:\/\//.test(faviconUrl ?? '')
        ? (faviconUrl ?? undefined)
        : undefined,
    },
    url: pageUrl(url, hosts),
    timestamp: new Date().toISOString(),
    footer: { text: hostname || 'Unknown Host' },
    color: 0xff0000,
  };
}
