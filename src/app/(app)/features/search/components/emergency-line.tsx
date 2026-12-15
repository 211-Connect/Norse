import { Phone } from 'lucide-react';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/app/(app)/shared/components/ui/tooltip';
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
    <TooltipProvider delayDuration={0}>
      <section
        aria-label={t('v2_emergency_region', 'Emergency')}
        className="mb-2 flex flex-wrap items-center gap-1.5 print:hidden"
        data-testid="always-on-911"
      >
        {lines.map((line, i) => {
          const help = hotlineHelp(line);
          const button = (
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
            >
              <Phone className="size-3 shrink-0" aria-hidden="true" />
              {hotlineText(line)}
            </DialButton>
          );
          if (!help) return <Fragment key={line.number}>{button}</Fragment>;
          return (
            <Tooltip key={line.number}>
              <TooltipTrigger asChild>{button}</TooltipTrigger>
              <TooltipContent
                side="top"
                align="start"
                collisionPadding={8}
                data-testid={`always-on-${line.number}-help`}
                className="hidden w-64 rounded-md border bg-white p-2 text-xs leading-snug text-gray-800 shadow-md md:block"
              >
                {t(help.key, help.text)}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </section>
    </TooltipProvider>
  );
}
