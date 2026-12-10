import { Phone } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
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

const LINK =
  'flex min-h-11 items-center gap-2 rounded-md px-2 text-sm no-underline focus-visible:ring-2 focus-visible:outline-none';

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
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const lines = emergencyLineHotlines(tenant, hotlines).map((line) =>
    translatedHotline(line, t),
  );

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      root.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="relative shrink-0 print:hidden"
      data-testid="always-on-911"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t('v2_emergency_region', 'Emergency')}
        className="relative flex size-9 cursor-pointer items-center justify-center rounded-lg border border-red-700 bg-red-50 text-red-700 hover:bg-red-100 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-1 focus-visible:outline-none after:absolute after:-inset-1 after:content-['']"
        data-testid="always-on-toggle"
        onClick={() => setOpen((v) => !v)}
      >
        <Phone className="size-4" aria-hidden="true" />
      </button>
      <div
        id={panelId}
        hidden={!open}
        role="group"
        aria-label={t('v2_emergency_region', 'Emergency')}
        className="absolute top-full right-0 z-40 mt-2 flex w-64 flex-col gap-1 rounded-lg border bg-white p-2 shadow-lg"
        data-testid="always-on-popup"
      >
        {lines.map((line, i) => {
          const help = hotlineHelp(line);
          return (
            <div key={line.number} className="flex flex-col">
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
                className={`${LINK} ${
                  i === 0
                    ? 'font-semibold text-red-700 hover:bg-red-50 focus-visible:ring-red-700'
                    : 'font-medium text-gray-800 hover:bg-gray-50 focus-visible:ring-gray-700'
                }`}
                testId={`always-on-${line.number}-link`}
              >
                <Phone className="size-4 shrink-0" aria-hidden="true" />
                {hotlineText(line)}
              </DialButton>
              {help && (
                <p
                  className="px-2 pb-1 text-xs leading-snug text-gray-700"
                  data-testid={`always-on-${line.number}-help`}
                >
                  {t(help.key, help.text)}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
