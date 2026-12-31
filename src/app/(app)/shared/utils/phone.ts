import { parsePhoneNumberFromString } from 'libphonenumber-js/min';

// Norse tenants are US 211 directories; numbers without a country code are
// interpreted as US numbers.
const DEFAULT_COUNTRY = 'US';

const parse = (raw: string) => {
  const phone = parsePhoneNumberFromString(raw, DEFAULT_COUNTRY);
  return phone?.isPossible() ? phone : undefined;
};

const KEYPAD = ['ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ'];

const keypadDigit = (letter: string) =>
  String(KEYPAD.findIndex((key) => key.includes(letter.toUpperCase())) + 2);

const VANITY_NUMBER =
  /(?<![A-Za-z0-9])(?:\+?1[-. ]*)?\(?([2-9]\d\d)\)?[-. ]*([A-Za-z0-9](?:(?:[-.]|\s(?=[A-Z0-9]))?[A-Za-z0-9]){6})/;
const SPELLED_EXTENSION = /^[A-Za-z]*\s*(?:ext(?:ension)?\.?|x)\s*(\d{1,6})/i;
const FIELD_EXTENSION = /^\s*(?:ext(?:ension)?\.?|x)?\s*(\d{1,6})(?![\d-])/i;
const FIRST_DIGITS = /\+?\d[\d\s().–-]*/;

const dialled = (written: string): { number: string; ext?: string } => {
  const phone = parse(written);
  if (phone) {
    return { number: phone.number, ext: phone.ext };
  }

  const vanity = VANITY_NUMBER.exec(written);
  if (vanity) {
    const [matched, area, line] = vanity;
    return {
      number: `+1${area}${line
        .replace(/[^A-Za-z0-9]/g, '')
        .replace(/[A-Za-z]/g, keypadDigit)}`,
      ext: SPELLED_EXTENSION.exec(
        written.slice(vanity.index + matched.length),
      )?.[1],
    };
  }

  const digits = FIRST_DIGITS.exec(written)?.[0] ?? '';
  return { number: digits.replace(/[^\d+]/g, '') };
};

/**
 * Human-readable phone number, e.g. `(253) 403-4437;ext=2` →
 * `(253) 403-4437 ext. 2`. Unparseable values are returned trimmed but
 * otherwise unchanged.
 */
export function formatPhoneNumber(raw: string | null | undefined): string {
  if (!raw) {
    return '';
  }

  const phone = parse(raw);
  if (!phone) {
    return raw.trim();
  }

  return phone.country === DEFAULT_COUNTRY
    ? phone.formatNational()
    : phone.formatInternational();
}

/**
 * `tel:` URI for a phone number. Extensions use a pause (`,`) rather than
 * RFC 3966 `;ext=`, because phone dialers dial the pause and ignore `;ext=`.
 */
export function getPhoneHref(raw: string | null | undefined): string {
  if (!raw) {
    return '';
  }

  const [written, field = ''] = raw.split(';ext=');
  const { number, ext = FIELD_EXTENSION.exec(field)?.[1] } = dialled(written);

  return `tel:${number}${ext ? `,${ext}` : ''}`;
}
