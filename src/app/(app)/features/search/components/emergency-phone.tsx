'use client';

import { Phone } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import {
  emergencyLineHotlines,
  hotlineHelp,
  hotlineText,
  labelNamesNumber,
  translatedHotline,
  withCommunityLine,
} from '@/utils/emergency-hotlines';

import { hotlinesOf, type V2Question } from '../v2/v2-contract';
import { DialButton, hotlineTone } from './dial-button';

export function EmergencyPhone({
  emergencyQ,
}: {
  emergencyQ?: Pick<V2Question, 'hotlines'>;
}) {
  const tenant = useAppConfig()?.search?.hotlines;
  const { t } = useTranslation('common');
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const lines = withCommunityLine(
    emergencyLineHotlines(tenant, hotlinesOf(emergencyQ)),
  ).map((line) => translatedHotline(line, t));

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (
        event instanceof MouseEvent &&
        root.current?.contains(event.target as Node)
      ) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div
      ref={root}
      onPointerEnter={(event) => setHovered(event.pointerType === 'mouse')}
      onPointerLeave={() => setHovered(false)}
      className="relative shrink-0 max-md:group-has-[textarea:focus]/bar:hidden xl:group-has-[textarea:focus]/bar:hidden print:hidden"
    >
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-expanded={open || hovered}
        aria-controls={panelId}
        aria-label={t('v2_emergency_region', 'Emergency')}
        data-testid="emergency-phone"
        className="relative size-9 rounded-full border-red-700 text-red-700 hover:bg-red-50 hover:text-red-700 after:absolute after:-inset-1 after:content-['']"
        onClick={() => {
          setHovered(false);
          setOpen((value) => !value);
        }}
      >
        <Phone className="size-5" aria-hidden="true" />
      </Button>
      <section
        id={panelId}
        hidden={!open && !hovered}
        aria-label={t('v2_emergency_region', 'Emergency')}
        data-testid="always-on-911"
        className="bg-card absolute top-full right-0 z-40 mt-1 flex w-72 max-w-[calc(100vw-1.5rem)] flex-col gap-2 rounded-md border border-red-700 p-2 shadow-md"
      >
        {lines.map((line) => {
          const help = hotlineHelp(line);
          const helpId = help && `${panelId}-${line.number}`;
          return (
            <div key={line.number} className="flex flex-col gap-0.5">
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
                testId={`always-on-${line.number}-link`}
                describedBy={helpId}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-semibold no-underline focus-visible:ring-2 focus-visible:outline-none ${hotlineTone(line.number)}`}
              >
                <Phone className="size-4 shrink-0" aria-hidden="true" />
                {hotlineText(line)}
              </DialButton>
              {help && (
                <p
                  id={helpId}
                  data-testid={`always-on-${line.number}-help`}
                  className="text-muted-foreground px-1 text-xs"
                >
                  {t(help.key, help.text)}
                </p>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
