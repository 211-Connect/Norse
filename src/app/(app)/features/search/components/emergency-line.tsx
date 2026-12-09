import { Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { DialButton } from './dial-button';
import {
  DEFAULT_HOTLINES,
  emergencyLineHotlines,
  hotlineHelp,
  hotlineText,
  labelNamesNumber,
  translatedHotline,
} from '@/utils/emergency-hotlines';
import { hotlinesOf, type V2Hotline } from '../v2/v2-contract';
import type { V2Question } from '../v2/v2-contract';

const CHIP =
  'relative inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs no-underline after:absolute after:-inset-y-2 after:inset-x-0 after:content-[""] focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:outline-none';

export { DEFAULT_HOTLINES, emergencyLineHotlines };

export const popupHotlines = (hotlines: V2Hotline[], tenant?: V2Hotline[]) =>
  emergencyLineHotlines(tenant, hotlines);

export const guideHotlines = (
  tenant: readonly unknown[] | null | undefined,
  emergencyQ?: Pick<V2Question, 'hotlines'>,
): V2Hotline[] => emergencyLineHotlines(tenant, hotlinesOf(emergencyQ));

export function EmergencyLine({ hotlines }: { hotlines?: V2Hotline[] }) {
  const tenant = useAppConfig()?.search?.hotlines;
  const { t } = useTranslation('common');
  const lines = emergencyLineHotlines(tenant, hotlines).map((line) =>
    translatedHotline(line, t),
  );
  return (
    <section
      aria-label={t('v2_emergency_region', 'Emergency')}
      className="mb-2 flex flex-wrap items-center gap-1.5 print:hidden"
      data-testid="always-on-911"
    >
      {lines.map((line, i) => (
        <div
          key={line.number}
          className="group relative flex min-w-0 flex-col items-start"
        >
          <DialButton
            number={line.number}
            ariaLabel={
              labelNamesNumber(line)
                ? t('v2_call_line_label_only', 'Call {{label}}', {
                    label: line.label,
                  })
                : t('v2_call_line_label', 'Call {{label}}: {{number}}', {
                    label: line.label,
                    number: line.number,
                  })
            }
            track="line"
            className={`${CHIP} ${
              i === 0
                ? 'border-red-700 bg-red-50 font-semibold text-red-700 hover:bg-red-100 focus-visible:ring-red-700'
                : 'border-gray-400 bg-white font-medium text-gray-800 hover:bg-gray-50 focus-visible:ring-gray-700'
            }`}
            testId={`always-on-${line.number}-link`}
            describedBy={
              hotlineHelp(line) ? `always-on-${line.number}-help` : undefined
            }
          >
            <Phone className="size-3 shrink-0" aria-hidden="true" />
            {hotlineText(line)}
          </DialButton>
          {hotlineHelp(line) && (
            <p
              id={`always-on-${line.number}-help`}
              role="tooltip"
              className="absolute top-full left-0 z-30 mt-1 hidden w-64 rounded-md border bg-white p-2 text-xs leading-snug text-gray-800 shadow-md md:group-focus-within:block md:group-hover:block"
              data-testid={`always-on-${line.number}-help`}
            >
              {t(hotlineHelp(line)!.key, hotlineHelp(line)!.text)}
            </p>
          )}
        </div>
      ))}
    </section>
  );
}
