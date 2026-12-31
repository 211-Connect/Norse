import {
  findPhoneNumbersInText,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/min';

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

const AREA_CODE = String.raw`(?![2-9]11|988)[2-9]\d\d`;
const SPELLED_NUMBER = new RegExp(
  String.raw`(?<![A-Za-z0-9])` +
    String.raw`(?:\+?1[-–. ]*\(?${AREA_CODE}\)?[-–. ]*|\(?${AREA_CODE}(?:\)\s*|[-–.]))` +
    String.raw`[A-Za-z0-9](?:[-–.]?[A-Za-z0-9]){6}`,
);
const SHORT_NUMBER =
  /(?<!\d[-–. ]?)(?:[2-9][-–.]?1[-–.]?1|988|[2-9]\d\d[-–. ]?\d{4}|\d{5,6})(?![-–.]?\d)|^\s*\d{3}\s*$/;
const SPELLED_EXTENSION = /^[A-Za-z]*\s*(?:ext(?:ension)?\.?|x)\s*(\d{1,6})/i;
const FIELD_EXTENSION =
  /^\s*(?:ext(?:ension)?[.:]?|x)?\s*#?\s*(\d{1,6})(?![\d-])/i;

type Dialled = { number: string; ext?: string };

const onKeypad = (text: string) =>
  text
    .replace(/[^A-Za-z0-9]/g, '')
    .replace(/[A-Za-z]/g, keypadDigit)
    .replace(/^1/, '');

const spelledNumber = (written: string) => {
  const match = SPELLED_NUMBER.exec(written);
  if (!match) return undefined;
  const after = written.slice(match.index + match[0].length);
  return {
    startsAt: match.index,
    number: `+1${onKeypad(match[0])}`,
    ext: SPELLED_EXTENSION.exec(after)?.[1],
  };
};

const digitNumber = (written: string) => {
  const [found] = findPhoneNumbersInText(written, DEFAULT_COUNTRY);
  return (
    found && {
      startsAt: found.startsAt,
      number: found.number.number,
      ext: found.number.ext,
    }
  );
};

const firstWholeNumber = (written: string): Dialled | undefined => {
  const digits = digitNumber(written);
  const spelled = spelledNumber(written);
  return spelled && !(digits && digits.startsAt <= spelled.startsAt)
    ? spelled
    : digits;
};

const shortNumber = (written: string): Dialled => ({
  number: (SHORT_NUMBER.exec(written)?.[0] ?? '').replace(/\D/g, ''),
});

const dialled = (written: string): Dialled =>
  parse(written) ?? firstWholeNumber(written) ?? shortNumber(written);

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
