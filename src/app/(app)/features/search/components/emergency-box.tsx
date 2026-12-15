'use client';

import { Phone } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { cn } from '@/app/(app)/shared/lib/utils';
import { translatedHotline } from '@/utils/emergency-hotlines';

import type { Answer, Question } from '../v2/question-types';
import { trackEmergencyShown } from '../v2/v2-analytics';
import type { V2Hotline } from '../v2/v2-contract';
import { DialButton } from './dial-button';

export type EmergencyAnswerTone = 'danger' | 'safe';

export function emergencyAnswerTone(answer: Answer): EmergencyAnswerTone {
  return answer.value === 'U-1' || answer.value === 'U-2' ? 'safe' : 'danger';
}

export function emergencyAnswerClass(
  tone: EmergencyAnswerTone,
  soft: boolean,
): string {
  if (tone === 'safe') {
    return 'border-gray-500 bg-gray-100 text-gray-900 hover:bg-gray-200';
  }
  return soft
    ? 'border-orange-400 text-orange-900'
    : 'border-red-700 text-red-700';
}

export const callLabel = (
  t: (key: string, fallback: string, values: Record<string, string>) => string,
  line: V2Hotline,
) =>
  t('v2_call_label', 'Call {{number}}, {{label}}', {
    number: line.number,
    label: translatedHotline(line, (key, fallback) => t(key, fallback, {}))
      .label,
  });

export function HotlineNumbers({
  hotlines = [],
  soft = false,
}: {
  hotlines?: V2Hotline[];
  soft?: boolean;
}) {
  const { t } = useTranslation('common');
  if (hotlines.length === 0) return null;
  return (
    <div className="flex flex-col gap-3" data-testid="search-hotline">
      <p className={cn('font-semibold', soft ? 'text-base' : 'text-lg')}>
        {t('v2_talk_now', 'You can talk to someone right now.')}
      </p>
      <div className="flex flex-wrap gap-2">
        {hotlines.map((line, i) => (
          <DialButton
            key={line.number}
            number={line.number}
            ariaLabel={callLabel(t, line)}
            track="box"
            className={cn(
              'flex min-h-11 items-center gap-2 rounded-lg px-4 font-semibold no-underline',
              i === 0
                ? soft
                  ? 'bg-orange-700 text-white'
                  : 'bg-red-700 text-white'
                : soft
                  ? 'border border-orange-700 bg-white text-orange-900'
                  : 'border border-red-700 bg-white text-red-700',
            )}
          >
            {i === 0 && <Phone className="size-4" aria-hidden="true" />}
            {t('v2_call_number', 'Call {{number}}', { number: line.number })}
          </DialButton>
        ))}
      </div>
    </div>
  );
}

export function EmergencyBox({
  question,
  hotlines,
  soft = false,
  busy = false,
  onAnswer,
  onSkip,
  headingId = 'emergency-question',
  announce = true,
}: {
  question?: Question;
  hotlines?: V2Hotline[];
  soft?: boolean;
  busy?: boolean;
  onAnswer?: (answer: Answer) => void;
  onSkip?: () => void;
  headingId?: string;
  announce?: boolean;
}) {
  const { t } = useTranslation('common');
  const tracked = useRef(false);
  useEffect(() => {
    if (!announce || tracked.current) return;
    tracked.current = true;
    trackEmergencyShown('box', soft);
  }, [question?.id]);
  return (
    <section
      aria-label={t('v2_emergency_help', 'Emergency help')}
      className={cn(
        'flex flex-col gap-2 rounded-lg border p-3 md:gap-3 md:p-4',
        soft ? 'border-orange-400 bg-orange-50' : 'border-red-700 bg-red-50',
      )}
      data-testid="search-emergency"
      data-soft={soft}
      role={announce ? (soft ? 'status' : 'alert') : undefined}
    >
      {question && (
        <h2
          id={headingId}
          tabIndex={-1}
          className={cn(
            'text-base font-semibold outline-none md:text-xl',
            soft ? 'text-orange-900' : 'text-red-700',
          )}
        >
          {question.text}
        </h2>
      )}
      <HotlineNumbers hotlines={hotlines} soft={soft} />
      {question && (question.answers.length > 0 || onSkip) && (
        <div
          role="group"
          aria-labelledby={headingId}
          className="grid grid-cols-2 gap-2 md:flex md:flex-wrap"
        >
          {question.answers.map((option) => (
            <Button
              variant="outline"
              key={option.label}
              type="button"
              className={cn(
                'h-auto min-h-11 min-w-0 justify-start rounded-lg bg-white px-3 py-2 text-left text-sm whitespace-normal',
                emergencyAnswerClass(emergencyAnswerTone(option), soft),
              )}
              disabled={busy}
              onClick={() => onAnswer?.(option)}
            >
              {option.label}
            </Button>
          ))}
          {onSkip && (
            <Button
              variant="link"
              type="button"
              className={cn(
                'col-span-2 h-auto min-h-11 justify-self-start px-1 text-left text-sm whitespace-normal underline',
                soft ? 'text-orange-900' : 'text-red-700',
              )}
              data-testid="emergency-skip"
              disabled={busy}
              onClick={onSkip}
            >
              {t('v2_skip_to_results', 'Skip to results')}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

export function PinnedNumbers({ hotlines = [] }: { hotlines?: V2Hotline[] }) {
  const { t } = useTranslation('common');
  if (hotlines.length === 0) return null;
  return (
    <div className="flex gap-2" data-testid="search-hotline-pinned">
      {hotlines.map((line, i) => (
        <DialButton
          key={line.number}
          number={line.number}
          ariaLabel={callLabel(t, line)}
          track="card"
          className={cn(
            'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold no-underline',
            i === 0
              ? 'bg-red-700 text-white'
              : 'border border-red-700 bg-white text-red-700',
          )}
        >
          {i === 0 && <Phone className="size-4" aria-hidden="true" />}
          {t('v2_call_number', 'Call {{number}}', { number: line.number })}
        </DialButton>
      ))}
    </div>
  );
}
