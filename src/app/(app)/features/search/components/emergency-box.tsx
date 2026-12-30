'use client';

import { Phone } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { cn } from '@/app/(app)/shared/lib/utils';
import {
  ROLE_HOTLINES,
  hotlineHelp,
  translatedHotline,
} from '@/utils/emergency-hotlines';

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
  return soft ? 'border-primary text-primary' : 'border-red-700 text-red-700';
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

function ShortLabel({ line }: { line: V2Hotline }) {
  const { t } = useTranslation('common');
  const help = hotlineHelp(line);
  if (!help) return null;
  return (
    <span
      className="text-sm font-medium"
      data-testid={`hotline-${line.number}-label`}
    >
      {t(help.shortKey, help.short)}
    </span>
  );
}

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
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-red-700 text-white'
                : soft
                  ? 'border border-primary bg-white text-primary'
                  : 'border border-red-700 bg-white text-red-700',
            )}
          >
            {i === 0 && <Phone className="size-4" aria-hidden="true" />}
            {t('v2_call_number', 'Call {{number}}', { number: line.number })}
            <ShortLabel line={line} />
          </DialButton>
        ))}
      </div>
    </div>
  );
}

export type EmergencyPrompt = {
  title: string;
  actions: {
    label: string;
    testId: string;
    params: URLSearchParams;
    onClick: () => void;
  }[];
};

export function EmergencyBox({
  question,
  hotlines,
  soft = false,
  slim = false,
  busy = false,
  onAnswer,
  onSkip,
  headingId = 'emergency-question',
  prompt,
}: {
  question?: Question;
  hotlines?: V2Hotline[];
  soft?: boolean;
  slim?: boolean;
  busy?: boolean;
  onAnswer?: (answer: Answer) => void;
  onSkip?: () => void;
  headingId?: string;
  prompt?: EmergencyPrompt;
}) {
  const { t } = useTranslation('common');
  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;
    trackEmergencyShown(prompt ? 'prompt' : 'box', soft);
  }, [question?.id]);
  if (prompt) {
    return (
      <section
        aria-label={t('v2_emergency_help', 'Emergency help')}
        className={cn(
          'flex rounded-lg border-[1.5px] border-[#d98c8c] bg-white px-2',
          slim
            ? 'items-center gap-2 py-1'
            : 'flex-col gap-2 py-3 md:gap-3 md:p-4',
        )}
        data-testid="crisis-prompt"
        role="status"
      >
        <h2
          id={headingId}
          tabIndex={-1}
          className={cn(
            'font-semibold outline-none',
            slim ? 'mr-auto text-sm' : 'text-lg',
          )}
        >
          {prompt.title}
        </h2>
        <div
          role="group"
          aria-labelledby={headingId}
          className={cn(slim ? 'flex gap-2' : 'grid grid-cols-2 gap-2')}
        >
          {prompt.actions.map((action) => (
            <form
              key={action.testId}
              method="get"
              className="contents"
              onSubmit={(event) => {
                event.preventDefault();
                action.onClick();
              }}
            >
              {[...action.params].map(([name, value], index) => (
                <input
                  key={`${name}-${index}`}
                  type="hidden"
                  name={name}
                  value={value}
                />
              ))}
              <Button
                variant="outline"
                type="submit"
                className={cn(
                  'h-auto min-w-0 rounded-md border-0 bg-gray-100 px-3 py-2 text-base whitespace-normal shadow-none hover:bg-gray-200',
                  slim ? 'min-h-11' : 'min-h-12',
                )}
                data-testid={action.testId}
              >
                {action.label}
              </Button>
            </form>
          ))}
        </div>
      </section>
    );
  }
  return (
    <section
      aria-label={t('v2_emergency_help', 'Emergency help')}
      className={cn(
        'flex flex-col gap-2 rounded-lg border p-3 md:gap-3 md:p-4',
        soft ? 'border-primary/30 bg-primary/10' : 'border-red-700 bg-red-50',
      )}
      data-testid="search-emergency"
      data-soft={soft}
      role={soft ? 'status' : 'alert'}
    >
      {question && (
        <h2
          id={headingId}
          tabIndex={-1}
          className={cn(
            'text-base font-semibold outline-none md:text-xl',
            soft ? 'text-primary' : 'text-red-700',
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
                soft ? 'text-primary' : 'text-red-700',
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

const CRISIS_BUTTON =
  'flex min-h-14 w-full items-center justify-center gap-2 rounded-lg px-4 text-lg font-semibold no-underline md:flex-1';

const NOT_CRISIS_LINK =
  'h-auto min-h-11 justify-start px-0 text-left text-sm font-medium whitespace-normal text-blue-700 underline underline-offset-2 hover:text-blue-900';

const CRISIS_LINK =
  'h-auto min-h-11 justify-start px-1 text-left text-sm font-semibold whitespace-normal text-red-700 underline';

export function CrisisCard({
  questionId,
  onNotCrisis,
  locationStep,
}: {
  questionId: string;
  onNotCrisis: () => void;
  locationStep?: ReactNode;
}) {
  const { t } = useTranslation('common');
  const [placeOpen, setPlaceOpen] = useState(false);
  const shownIds = useRef(new Set<string>());
  useEffect(() => {
    if (shownIds.current.has(questionId)) return;
    shownIds.current.add(questionId);
    trackEmergencyShown('card', false);
  }, [questionId]);
  const { emergency, crisis } = ROLE_HOTLINES;
  return (
    <section
      aria-label={t('v2_emergency_help', 'Emergency help')}
      className="flex flex-col gap-3 rounded-lg border-2 border-red-700 bg-red-50 p-4"
      data-testid="crisis-card"
      role="alert"
    >
      <h2 className="text-xl font-semibold text-red-700">
        {t('v2_crisis_card_title', 'Help is available right now')}
      </h2>
      <div className="flex flex-col gap-3 md:flex-row">
        <DialButton
          number={emergency.number}
          ariaLabel={callLabel(t, emergency)}
          testId="crisis-call-911"
          track="card"
          className={cn(CRISIS_BUTTON, 'bg-red-700 text-white')}
        >
          <Phone className="size-5" aria-hidden="true" />
          {t('v2_call_number', 'Call {{number}}', { number: emergency.number })}
          <ShortLabel line={emergency} />
        </DialButton>
        <DialButton
          number={crisis.number}
          ariaLabel={callLabel(t, crisis)}
          testId="crisis-call-988"
          track="card"
          className={cn(CRISIS_BUTTON, 'bg-gray-900 text-white')}
        >
          {t('v2_call_number', 'Call {{number}}', { number: crisis.number })}
          <ShortLabel line={crisis} />
        </DialButton>
        <a
          href={`sms:${crisis.number}`}
          data-testid="crisis-text-988"
          className={cn(
            CRISIS_BUTTON,
            'border border-gray-900 bg-white text-gray-900 md:hidden',
          )}
        >
          {t('v2_text_988', 'Text 988')}
        </a>
      </div>
      <div className="flex flex-wrap items-center gap-x-3">
        <p className="text-sm">
          {t(
            'v2_crisis_someone_else',
            'Calling for someone else? 988 helps you help them.',
          )}
        </p>
        <Button
          variant="link"
          type="button"
          className={NOT_CRISIS_LINK}
          data-testid="crisis-not-crisis"
          onClick={onNotCrisis}
        >
          {t('v2_crisis_not_crisis', 'See regular results')}
        </Button>
      </div>
      {locationStep && (
        <div className="flex flex-col gap-1">
          <Button
            variant="link"
            type="button"
            aria-expanded={placeOpen}
            className={CRISIS_LINK}
            data-testid="crisis-add-location"
            onClick={() => setPlaceOpen((open) => !open)}
          >
            {t('v2_crisis_add_location', 'Add your location for help near you')}
          </Button>
          {placeOpen && locationStep}
        </div>
      )}
    </section>
  );
}
