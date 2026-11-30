import { Phone } from 'lucide-react';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { DialButton } from './dial-button';
import { dialDigits as digitsOf } from '../v2/v2-analytics';
import { hotlinesOf, type V2Hotline } from '../v2/v2-contract';
import type { V2Question } from '../v2/v2-contract';

const CHIP =
  'relative inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs no-underline after:absolute after:-inset-y-2 after:inset-x-0 after:content-[""] focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:outline-none';

export const DEFAULT_HOTLINES: V2Hotline[] = [
  { label: 'Emergency: call 911', number: '911' },
  { label: 'Crisis line', number: '988' },
];

export function emergencyLineHotlines(
  ...lists: (readonly unknown[] | null | undefined)[]
): V2Hotline[] {
  const seen = new Set<string>();
  const out: V2Hotline[] = [];
  for (const list of [...lists, DEFAULT_HOTLINES]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const { label, number } = (item ?? {}) as Record<string, unknown>;
      if (typeof label !== 'string' || typeof number !== 'string') continue;
      if (!label.trim() || !number.trim()) continue;
      const key = digitsOf(number);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({ label: label.trim(), number: number.trim() });
    }
  }
  return out;
}

export const popupHotlines = (hotlines: V2Hotline[], tenant?: V2Hotline[]) =>
  emergencyLineHotlines(tenant, hotlines);

export const guideHotlines = (
  tenant: readonly unknown[] | null | undefined,
  emergencyQ?: Pick<V2Question, 'hotlines'>,
): V2Hotline[] => emergencyLineHotlines(tenant, hotlinesOf(emergencyQ));

export function EmergencyLine({ hotlines }: { hotlines?: V2Hotline[] }) {
  const tenant = useAppConfig()?.search?.hotlines;
  const lines = emergencyLineHotlines(tenant, hotlines);
  return (
    <section
      aria-label="Emergency"
      className="mb-2 flex flex-wrap items-center gap-1.5 print:hidden"
      data-testid="always-on-911"
    >
      {lines.map((line, i) => (
        <DialButton
          key={line.number}
          number={line.number}
          ariaLabel={`Call ${line.number}, ${line.label}`}
          track="line"
          className={`${CHIP} ${
            i === 0
              ? 'border-red-700 bg-red-50 font-semibold text-red-700 hover:bg-red-100 focus-visible:ring-red-700'
              : 'border-gray-400 bg-white font-medium text-gray-800 hover:bg-gray-50 focus-visible:ring-gray-700'
          }`}
          testId={`always-on-${line.number}-link`}
        >
          <Phone className="size-3 shrink-0" aria-hidden="true" />
          {line.label}: {line.number}
        </DialButton>
      ))}
    </section>
  );
}
