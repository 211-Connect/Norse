'use client';

import { useLockPageScroll } from '@/app/(app)/shared/hooks/use-lock-page-scroll';
import { atom, useSetAtom } from 'jotai';
import { ArrowUp, Check, Info, Phone } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SafeExitLink } from '@/app/(app)/shared/components/safe-exit-link';
import { Button } from '@/app/(app)/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/app/(app)/shared/components/ui/dialog';
import { emergencyPopupOpenAtom } from '@/app/(app)/shared/store/dialogs';
import { cn } from '@/app/(app)/shared/lib/utils';

import { trackEmergencyShown } from '../v2/v2-analytics';
import { DialButton } from './dial-button';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { popupHotlines } from './emergency-line';

import { styleOf, type V2Hotline, type V2Question } from '../v2/use-v2-search';
import { cardWording, countTone, optionDescription } from '../v2/v2-contract';

import type { Answer } from '../v2/question-types';

export type Question = {
  id: string;
  type?: keyof typeof QUESTION_STYLES;
  text: string;
  why?: string;
  multi?: boolean;
  answers: Answer[];
};
export const searchClearedAtom = atom(false);
export const flaggedAtom = atom<string[]>([]);

export function OtherBox({
  className,
  onSubmit,
  placeholder,
  autoFocus,
}: {
  className?: string;
  autoFocus?: boolean;
  onSubmit: (text: string) => void;
  placeholder: string;
}) {
  const [text, setText] = useState('');
  const send = () => {
    if (!text.trim()) return;
    onSubmit(text.trim());
    setText('');
  };

  return (
    <div className={cn('relative w-full', className)}>
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={text}
        autoFocus={autoFocus}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            send();
          }
        }}
        className="border-control-border focus-visible:ring-primary focus:border-primary min-h-12 w-full rounded-lg border bg-white py-2 pr-12 pl-4 text-base outline-none focus:outline-none focus-visible:ring-2"
        data-testid="other-box"
      />
      <Button
        size="icon"
        type="button"
        aria-label="Send your answer"
        className="absolute top-2 right-2 size-8 rounded-lg after:absolute after:-inset-1.5 after:content-['']"
        onClick={send}
      >
        <ArrowUp className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

const ORANGE = {
  card: 'border-orange-400 bg-orange-50',
  label: 'text-orange-800',
  title: '',
  button: 'border-orange-400 text-orange-900 bg-white',
};
const QUIET = {
  card: 'border-primary/30 bg-primary/10',
  label: 'text-primary',
  title: 'Tell us more to get better results',
  button: 'border-control-border bg-white',
};

export function OptionCount({
  count,
  className,
}: {
  count?: number | null;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const tone = countTone(count);
  if (tone === 'none') return null;
  return (
    <span
      data-testid="option-count"
      data-tone={tone}
      className={cn(
        'text-xs font-normal',
        tone === 'zero'
          ? 'font-semibold text-red-700'
          : 'text-muted-foreground',
        className,
      )}
    >
      {t('search.v2_option_services_count', { count: count as number })}
    </span>
  );
}

export function InfoToggle({
  label,
  className,
  testId,
  textClassName,
  children,
}: {
  label: string;
  className?: string;
  testId: string;
  textClassName?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        type="button"
        aria-label={label}
        aria-expanded={open}
        data-testid={testId}
        className={cn(
          'text-muted-foreground hover:text-foreground size-11 shrink-0 rounded-full',
          className,
        )}
        onClick={() => setOpen((v) => !v)}
      >
        <Info className="size-6" aria-hidden="true" />
      </Button>
      {open && (
        <p
          className={cn(
            'text-muted-foreground bg-muted/50 order-last w-full basis-full rounded-lg px-3 py-2 text-sm',
            textClassName,
          )}
          data-testid={`${testId}-text`}
        >
          {children}
        </p>
      )}
    </>
  );
}

export function OptionCard({
  description,
  className,
  children,
}: {
  description?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn('relative flex flex-col rounded-lg border', className)}
      data-testid="option-card"
    >
      {children}
      {description && (
        <InfoToggle
          label="More about this option"
          testId="option-info"
          className="absolute top-0 right-0"
          textClassName="bg-transparent pt-0 pr-12 pl-4"
        >
          {description}
        </InfoToggle>
      )}
    </div>
  );
}

export const QUESTION_STYLES = {
  emergency: {
    card: 'border-red-700 bg-red-50',
    label: 'text-red-700',
    title: '',
    button: 'border-red-700 text-red-700 bg-white',
  },
  standard: ORANGE,
  subtle: QUIET,
  none: QUIET,
};

export const SHOW_QUICK_EXIT_ON_EMERGENCY = true;

export const emergencyPopupDismissedAtom = atom<string | null>(null);

const POPUP_BUTTON =
  'flex h-auto min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3 text-center text-lg font-semibold no-underline focus-visible:ring-4 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-red-800 focus-visible:outline-none disabled:opacity-60';

function PopupQuickExit() {
  if (!SHOW_QUICK_EXIT_ON_EMERGENCY) return null;
  return (
    <SafeExitLink
      className="fixed top-4 right-4 flex min-h-11 items-center gap-1 rounded-lg bg-white px-4 text-sm font-semibold text-red-800 no-underline shadow-lg focus-visible:ring-4 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-red-800 focus-visible:outline-none"
      testId="emergency-popup-quick-exit"
    />
  );
}

const POPUP_TITLE_FALLBACK = 'Are you in danger right now?';

export function EmergencyPopup({
  mode,
  question,
  hotlines,
  busy = false,
  onAnswer,
  onContinue,
}: {
  mode: 'ask' | 'danger';
  question: V2Question;
  hotlines: V2Hotline[];
  busy?: boolean;
  onAnswer: (value: string) => void;
  onContinue: () => void;
}) {
  useLockPageScroll(true);
  const tenantHotlines = useAppConfig()?.search?.hotlines;
  const shownIds = useRef(new Set<string>());
  useEffect(() => {
    if (shownIds.current.has(question.id)) return;
    shownIds.current.add(question.id);
    trackEmergencyShown('popup', false);
  }, [question.id]);
  const setPopupOpen = useSetAtom(emergencyPopupOpenAtom);
  useEffect(() => {
    setPopupOpen(true);
    return () => setPopupOpen(false);
  }, [setPopupOpen]);
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    contentRef.current
      ?.querySelector<HTMLElement>('[data-popup-first], button, a[href]')
      ?.focus();
  }, [mode]);
  return (
    <Dialog open modal>
      <DialogContent
        bare
        overlay={false}
        withClose={false}
        ref={contentRef}
        data-testid="emergency-popup"
        data-mode={mode}
        aria-busy={busy}
        className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-6 overflow-y-auto bg-red-800 p-6 pt-20 text-white outline-none"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          contentRef.current
            ?.querySelector<HTMLElement>('[data-popup-first]')
            ?.focus();
        }}
      >
        <DialogTitle className="max-w-md text-center text-3xl leading-tight font-bold tracking-normal">
          {mode === 'ask'
            ? question.stem.trim() || POPUP_TITLE_FALLBACK
            : 'Call for help now'}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {mode === 'ask'
            ? 'Choose the answer that fits. Your answer changes the search.'
            : 'Call 911 or 988, or continue to the results.'}
        </DialogDescription>
        <div
          className="flex w-full max-w-md flex-col gap-3"
          data-testid="emergency-popup-actions"
        >
          {mode === 'ask' &&
            question.options.map((option, i) => (
              <Button
                key={option.value}
                type="button"
                disabled={busy}
                data-popup-first={i === 0 ? '' : undefined}
                data-testid={`emergency-answer-${option.value}`}
                className={cn(
                  POPUP_BUTTON,
                  i === 0
                    ? 'bg-white text-red-800 hover:bg-white/90'
                    : 'border-2 border-white bg-transparent text-white hover:bg-white/10',
                )}
                onClick={() => onAnswer(option.value)}
              >
                {option.label}
              </Button>
            ))}
          {mode === 'danger' && (
            <>
              {popupHotlines(hotlines, tenantHotlines).map((line, i) => (
                <DialButton
                  key={line.number}
                  number={line.number}
                  ariaLabel={`Call ${line.number}, ${line.label}`}
                  testId={`emergency-call-${line.number}`}
                  track="popup"
                  className={cn(
                    POPUP_BUTTON,
                    'text-2xl',
                    i === 0
                      ? 'bg-white text-red-800'
                      : 'border-2 border-white bg-transparent text-white',
                  )}
                >
                  <Phone className="size-6" aria-hidden="true" />
                  Call {line.number}
                </DialButton>
              ))}
              <Button
                type="button"
                className={cn(
                  POPUP_BUTTON,
                  'mt-4 border border-white bg-transparent text-base text-white underline hover:bg-white/10',
                )}
                data-testid="emergency-popup-continue"
                onClick={onContinue}
              >
                Continue to results
              </Button>
            </>
          )}
        </div>
        <PopupQuickExit />
      </DialogContent>
    </Dialog>
  );
}

export function useAnswerPicks(questionId?: string) {
  const [state, setState] = useState<{ id?: string; labels: string[] }>({
    labels: [],
  });
  const picks = state.id === questionId ? state.labels : [];
  const toggle = (label: string) =>
    setState((prev) => {
      const labels = prev.id === questionId ? prev.labels : [];
      return {
        id: questionId,
        labels: labels.includes(label)
          ? labels.filter((pick) => pick !== label)
          : [...labels, label],
      };
    });
  const clear = () => setState({ labels: [] });
  return { picks, toggle, clear };
}

export function PickMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded border',
        on
          ? 'bg-primary border-primary text-primary-foreground'
          : 'border-control-border bg-white',
      )}
    >
      {on && <Check className="size-3.5" />}
    </span>
  );
}

export function PicksStatus({
  count,
  total,
}: {
  count: number;
  total: number;
}) {
  return (
    <p className="sr-only" role="status">
      {count > 0 ? `${count} picked, ${resultCount(total)}.` : ''}
    </p>
  );
}

export const PICKED = 'border-primary bg-primary/10 text-foreground';
export const resultCount = (count: number) =>
  `${count} ${count === 1 ? 'result' : 'results'}`;

export function toCardQuestion(q: V2Question): Question & { values: string[] } {
  return {
    id: q.id,
    type: styleOf(q),
    ...cardWording(q),
    values: q.options.map((o) => o.value),
    answers: q.options.map((o) => ({
      label: o.label,
      add: [o.value],
      keeps: o.results_count ?? undefined,
      value: o.value,
      description: optionDescription(o),
    })),
  };
}

export const valueOfLabel = (q: V2Question, label: string) =>
  q.options.find((o) => o.label === label)?.value ?? label;
