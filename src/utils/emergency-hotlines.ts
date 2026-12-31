export type Hotline = { label: string; number: string };

export function dialDigits(number: string): string {
  const digits = number.replace(/\D/g, '');
  return digits.length === 11 && digits.startsWith('1')
    ? digits.slice(1)
    : digits;
}

export const ROLE_HOTLINES = {
  emergency: { label: 'Emergency: call 911', number: '911' },
  crisis: { label: 'Crisis line', number: '988' },
  community: { label: 'Call center', number: '211' },
} satisfies Record<string, Hotline>;

export const DEFAULT_HOTLINES: Hotline[] = [
  ROLE_HOTLINES.emergency,
  ROLE_HOTLINES.crisis,
];

export const contactNumberOf = (tenantNumber?: string | null): string =>
  tenantNumber?.trim() || ROLE_HOTLINES.community.number;

export function emergencyLineHotlines(
  ...lists: (readonly unknown[] | null | undefined)[]
): Hotline[] {
  const seen = new Set<string>();
  const out: Hotline[] = [];
  for (const list of [...lists, DEFAULT_HOTLINES]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const { label, number } = (item ?? {}) as Record<string, unknown>;
      if (typeof label !== 'string' || typeof number !== 'string') continue;
      if (!label.trim() || !number.trim()) continue;
      const key = dialDigits(number);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({ label: label.trim(), number: number.trim() });
    }
  }
  return out;
}

export const withCommunityLine = (lines: Hotline[]): Hotline[] =>
  lines.some(
    (line) => dialDigits(line.number) === ROLE_HOTLINES.community.number,
  )
    ? lines
    : [...lines, ROLE_HOTLINES.community];

export const labelNamesNumber = ({ label, number }: Hotline): boolean =>
  label.includes(number);

export const hotlineText = (line: Hotline): string =>
  labelNamesNumber(line) ? line.label : `${line.label}: ${line.number}`;

type HelpText = {
  key: string;
  text: string;
  shortKey: string;
  short: string;
};

const HELP: Record<string, HelpText> = {
  '911': {
    key: 'v2_hotline_help_911',
    text: '911: police, fire or ambulance, now.',
    shortKey: 'v2_hotline_short_911',
    short: 'Emergency',
  },
  '988': {
    key: 'v2_hotline_help_988',
    text: '988: call or text if you feel unsafe or in emotional crisis.',
    shortKey: 'v2_hotline_short_988',
    short: 'Emotional crisis',
  },
  '211': {
    key: 'v2_hotline_help_211',
    text: '211: call center for local help and services.',
    shortKey: 'v2_hotline_short_211',
    short: 'Call center',
  },
};

export const hotlineHelp = (line: Hotline): HelpText | undefined =>
  HELP[dialDigits(line.number)];

const DEFAULT_LABEL_KEYS: Record<string, string> = {
  'Emergency: call 911': 'v2_hotline_emergency',
  'Crisis line': 'v2_hotline_crisis',
  'Call center': 'v2_hotline_short_211',
  Emergency: 'v2_emergency_region',
};

export function translatedHotline(
  line: Hotline,
  t: (key: string, fallback: string) => string,
): Hotline {
  const key = DEFAULT_LABEL_KEYS[line.label];
  return key ? { ...line, label: t(key, line.label) } : line;
}
