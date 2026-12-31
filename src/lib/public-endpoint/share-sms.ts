import { isTenantUrl } from './share-links';

/**
 * What the Share dialog may text, and to whom. The browser sends the text,
 * so it is rebuilt here from the only two parts it should have: a title and
 * a link to the tenant's own site. Pure.
 */

const MAX_TITLE_LENGTH = 160;
const MAX_URL_LENGTH = 1_000;

/**
 * +1 area codes outside the United States and Canada, and premium-rate 900:
 * billed as international or premium, and used for SMS fraud.
 */
const EXCLUDED_AREA_CODES = new Set(
  (
    '242 246 264 268 284 345 441 473 649 658 664 721 758 767 784 809 829 849 ' +
    '868 869 876 900'
  ).split(' '),
);

/** A US or Canadian number as E.164 (`+12065550100`), else null. */
export function toUsCaPhone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 32) return null;
  const digits = value.replace(/[\s\-().]/g, '');
  const match = /^(?:\+?1)?([2-9]\d{2})([2-9]\d{6})$/.exec(digits);
  if (!match || EXCLUDED_AREA_CODES.has(match[1])) return null;
  return `+1${match[1]}${match[2]}`;
}

/** A web address or a phone number, as a scam text would carry. */
const LINK_LIKE = /:\/\/|www\.|[\p{L}\p{N}-]\.\p{L}{2,}/iu;
const PHONE_LIKE = /(?:\p{Nd}[\s().+-]*){7,}/u;

/**
 * The text to send, or null when `message` has no link to the tenant's own
 * site. A title that itself holds a link or a phone number is left out.
 */
export function shareSmsText(
  message: unknown,
  hosts: ReadonlySet<string>,
): string | null {
  if (typeof message !== 'string' || message.length > 4_000) return null;
  const parts = message.trim().split(/\s*\n\s*/);
  const url = parts.pop();
  if (!url || url.length > MAX_URL_LENGTH || /\s/.test(url)) return null;
  if (!isTenantUrl(url, hosts)) return null;

  const title = parts
    .join(' ')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim();
  if (!title || LINK_LIKE.test(title) || PHONE_LIKE.test(title)) return url;

  const characters = [...title];
  const short =
    characters.length > MAX_TITLE_LENGTH
      ? `${characters.slice(0, MAX_TITLE_LENGTH - 1).join('')}…`
      : title;
  return `${short}\n\n${url}`;
}
