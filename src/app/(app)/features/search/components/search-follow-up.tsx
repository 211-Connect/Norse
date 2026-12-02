'use client';

import { useLockPageScroll } from '@/app/(app)/shared/hooks/use-lock-page-scroll';
import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { ArrowUp, Check, ChevronDown, Info, Phone } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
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

import {
  trackEmergencyShown,
  trackQuestionAnswered,
  trackQuestionShown,
} from '../v2/v2-analytics';
import { DialButton } from './dial-button';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { emergencyLineHotlines, popupHotlines } from './emergency-line';
import { callLabel, EmergencyBox, PinnedNumbers } from './emergency-box';
import { dialDigits } from '@/utils/emergency-hotlines';

import {
  emergencyQuestionOf,
  hotlinesOf,
  isDangerDismissed,
  isSoftEmergency,
  refineQuestionOf,
  styleOf,
  useCrisisTextCheck,
  useV2Navigate,
  useV2Search,
  useV2Url,
  type V2Hotline,
  type V2Question,
} from '../v2/use-v2-search';
import {
  cardWording,
  countTone,
  emergencyPopupMode,
  followUpSafety,
  isUrgencyAnswered,
  optionDescription,
  otherChanges,
  type V2Changes,
  visibleOptions,
  withEmergencyAnswers,
} from '../v2/v2-contract';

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
  'flex h-auto min-h-14 w-full min-w-0 cursor-pointer whitespace-normal items-center justify-center gap-2 rounded-xl px-4 py-3 text-center text-lg font-semibold no-underline focus-visible:ring-4 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-red-800 focus-visible:outline-none disabled:opacity-60';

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

const ALWAYS_OFFERED = ['911', '988'];

function PopupCalls({
  hotlines,
  compact,
}: {
  hotlines: V2Hotline[];
  compact: boolean;
}) {
  const { t } = useTranslation('common');
  const lines = compact
    ? ALWAYS_OFFERED.flatMap((number) =>
        hotlines.filter((line) => dialDigits(line.number) === number),
      )
    : hotlines;
  return (
    <div
      className={compact ? 'mt-3 grid grid-cols-2 gap-3' : 'contents'}
      data-testid="emergency-popup-calls"
    >
      {lines.map((line, i) => (
        <DialButton
          key={line.number}
          number={line.number}
          ariaLabel={callLabel(t, line)}
          testId={`emergency-call-${line.number}`}
          track="popup"
          className={cn(
            POPUP_BUTTON,
            compact ? 'px-2 text-lg' : 'text-2xl',
            i === 0
              ? 'bg-white text-red-800'
              : 'border-2 border-white bg-transparent text-white',
          )}
        >
          <Phone className="size-6 shrink-0" aria-hidden="true" />
          {t('v2_call_number', 'Call {{number}}', { number: line.number })}
        </DialButton>
      ))}
    </div>
  );
}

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
  const { t } = useTranslation('common');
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
        className="fixed inset-0 z-[70] flex flex-col items-center [justify-content:safe_center] gap-6 overflow-y-auto bg-red-800 p-6 pt-20 text-white outline-none"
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
            ? question.stem.trim() ||
              t('v2_popup_title_fallback', POPUP_TITLE_FALLBACK)
            : t('v2_popup_call_now', 'Call for help now')}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {mode === 'ask'
            ? t(
                'v2_popup_choose',
                'Choose the answer that fits. Your answer changes the search.',
              )
            : t(
                'v2_popup_call_description',
                'Call 911 or 988, or continue to the results.',
              )}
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
          {mode === 'ask' && (
            <PopupCalls
              hotlines={popupHotlines(hotlines, tenantHotlines)}
              compact
            />
          )}
          {mode === 'danger' && (
            <>
              <PopupCalls
                hotlines={popupHotlines(hotlines, tenantHotlines)}
                compact={false}
              />
              <Button
                type="button"
                className={cn(
                  POPUP_BUTTON,
                  'mt-4 border border-white bg-transparent text-base text-white underline hover:bg-white/10',
                )}
                data-testid="emergency-popup-continue"
                onClick={onContinue}
              >
                {t('v2_popup_continue', 'Continue to results')}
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

const refineCollapsedAtom = atom(false);
const PIN_TOP = 48;
const PINNED =
  'fixed inset-x-0 top-12 z-30 flex max-h-[calc(100dvh-8rem)] flex-col gap-1 overflow-y-auto overscroll-contain border-b bg-white px-2.5 py-1 shadow-sm print:hidden';

function AddMoreLine({
  noted,
  onSubmit,
}: {
  noted: string;
  onSubmit: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation('common');
  return (
    <div
      className="border-primary/30 bg-primary/10 flex flex-col gap-2 rounded-lg border px-3"
      data-testid="search-refine-question"
      data-question="done"
    >
      <Button
        variant="link"
        type="button"
        aria-expanded={open}
        aria-controls="add-more-box"
        className="h-auto min-h-11 w-full justify-between gap-2 text-left text-sm font-semibold no-underline"
        onClick={() => setOpen((v) => !v)}
      >
        {t('v2_add_more', 'Add more about your situation')}
        <ChevronDown
          className={cn('size-4 shrink-0', open && 'rotate-180')}
          aria-hidden="true"
        />
      </Button>
      <div id="add-more-box" hidden={!open} className="pb-3">
        {open && (
          <OtherBox
            autoFocus
            placeholder={t('v2_tell_us', 'Tell us in your own words')}
            onSubmit={onSubmit}
          />
        )}
      </div>
      <p className="pb-2 text-sm empty:hidden" role="status">
        {noted}
      </p>
    </div>
  );
}

const PHONE_QUERY = '(max-width: 767.98px)';

function usePhonePin(
  collapsed: boolean,
  setCollapsed: (next: boolean) => void,
) {
  const holderRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const [height, setHeight] = useState<number>();
  const live = useRef({ pinned, collapsed, before: false, openedAt: 0 });
  live.current.pinned = pinned;
  live.current.collapsed = collapsed;

  useEffect(() => {
    const phone = window.matchMedia(PHONE_QUERY);
    const read = () => {
      const holder = holderRef.current;
      if (!holder) return;
      const state = live.current;
      const next =
        phone.matches && holder.getBoundingClientRect().top < PIN_TOP;
      if (next !== state.pinned) {
        state.pinned = next;
        if (next) {
          state.before = state.collapsed;
          setHeight(holder.offsetHeight);
          setCollapsed(true);
        } else {
          setHeight(undefined);
          setCollapsed(state.before);
        }
        setPinned(next);
        return;
      }
      const typing =
        holder.contains(document.activeElement) &&
        /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '');
      if (
        state.pinned &&
        !state.collapsed &&
        !typing &&
        Math.abs(window.scrollY - state.openedAt) > PIN_TOP
      ) {
        setCollapsed(true);
      }
    };
    read();
    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    return () => {
      window.removeEventListener('scroll', read);
      window.removeEventListener('resize', read);
    };
  }, [setCollapsed]);

  const toggle = () => {
    live.current.openedAt = window.scrollY;
    setCollapsed(!collapsed);
  };
  return { holderRef, pinned, height, toggle };
}

export function useFollowUpSafety() {
  const checkCrisis = useCrisisTextCheck();
  const urlQuery = useRef<string | null>(null);
  urlQuery.current = useSearchParams()?.get('query') ?? null;
  return async (
    text: string,
    seen: Parameters<typeof followUpSafety>[0],
  ): Promise<Pick<V2Changes, 'asked' | 'urgency'> | null> => {
    const mayKeep = followUpSafety(seen, false).asked !== null;
    if (!mayKeep) return followUpSafety(seen, true);
    const queryAtSubmit = urlQuery.current;
    const isCrisis = await checkCrisis(text);
    if (urlQuery.current !== queryAtSubmit) return null;
    return followUpSafety(seen, isCrisis);
  };
}

export function SearchRefineQuestion() {
  const tenantHotlines = useAppConfig()?.search?.hotlines;
  const { data, isFetching, isPlaceholderData, query: label } = useV2Search();
  const { refine, params, asked, needs, passedNeeds, foreignUrgency } =
    useV2Url();
  const { answer: answerWrite, write, isPending: isWriting } = useV2Navigate();
  const followUp = useFollowUpSafety();
  const writeAnswer: typeof answerWrite = (q, picked, extra) => {
    trackQuestionAnswered(q, picked);
    answerWrite(q, picked, extra);
  };
  const [collapsed, setCollapsed] = useAtom(refineCollapsedAtom);
  const setFlagged = useSetAtom(flaggedAtom);
  const emergencyQ = emergencyQuestionOf(data);
  const dismissed = isDangerDismissed(
    useAtomValue(emergencyPopupDismissedAtom),
    label,
    params.get('urgency'),
  );
  const setDismissed = useSetAtom(emergencyPopupDismissedAtom);
  const popupMode = dismissed
    ? null
    : emergencyPopupMode(
        emergencyQ,
        params.get('urgency'),
        foreignUrgency ? asked.filter((id) => id !== emergencyQ?.id) : asked,
        isPlaceholderData,
      );
  const askedForNext = !emergencyQ
    ? asked
    : dismissed
      ? [...asked, emergencyQ.id]
      : popupMode === 'danger'
        ? asked.filter((id) => id !== emergencyQ.id)
        : asked;
  const v2 = refineQuestionOf(data, askedForNext, params.get('urgency'));
  const isPending = isFetching || isWriting;
  const question: Question = v2
    ? toCardQuestion(v2)
    : {
        id: 'done',
        text: 'Is there anything else we should know?',
        why: 'Every question that changes the results is answered.',
        answers: [],
      };
  const shownIds = useRef(new Set<string>());
  useEffect(() => {
    if (!v2 || popupMode || isPlaceholderData || shownIds.current.has(v2.id))
      return;
    shownIds.current.add(v2.id);
    trackQuestionShown(v2);
  }, [v2?.id, popupMode, isPlaceholderData]);
  const { picks, toggle } = useAnswerPicks(question.id);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [question.id]);
  const { shown: shownAnswers, hidden: hiddenCount } = visibleOptions(
    { placement: v2?.placement },
    question.answers.map((a) => ({ ...a, value: a.value ?? a.label })),
    showAll,
  );
  const [noted, setNoted] = useState('');
  const pin = usePhonePin(collapsed, setCollapsed);
  const quiet = !v2 || QUESTION_STYLES[styleOf(v2)] === QUIET;
  useEffect(() => {
    if (quiet && window.matchMedia(PHONE_QUERY).matches) {
      setCollapsed(true);
      return;
    }
    if (!pin.pinned) setCollapsed(false);
  }, [question.id]);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    questionRef.current?.focus({ preventScroll: true });
  }, [question.id]);

  if (!label || refine || !data) return null;
  const type: keyof typeof QUESTION_STYLES = v2 ? styleOf(v2) : 'none';
  const style = QUESTION_STYLES[type];
  const hotlines = emergencyLineHotlines(
    tenantHotlines,
    hotlinesOf(emergencyQ),
  );
  const soft = isSoftEmergency(emergencyQ);

  const submitOther = (text: string) => {
    setNoted('Thank you. We added that to your search.');
    setFlagged((prev) => [...prev, text]);
    moveFocus.current = true;
    const changes = otherChanges(
      isPlaceholderData ? undefined : v2,
      params.get('query'),
      text,
      { needs, passedNeeds },
    );
    void followUp(text, {
      emergencyId: emergencyQ?.id,
      asked,
      urgency: params.get('urgency'),
      foreignUrgency,
    }).then((safety) => safety && write({ ...changes, ...safety }));
  };
  const answer = (labels: string[] = []) => {
    if (!v2) return;
    setNoted('');
    moveFocus.current = true;
    writeAnswer(
      v2,
      labels.map((l) => valueOfLabel(v2, l)),
    );
  };
  const skipEmergency = () => {
    if (!emergencyQ) return;
    moveFocus.current = true;
    trackQuestionAnswered(emergencyQ, []);
    write({ asked: [...new Set([...asked, emergencyQ.id])] });
  };
  const onPopupAnswer = (value: string) => {
    if (!emergencyQ) return;
    moveFocus.current = true;
    writeAnswer(withEmergencyAnswers(emergencyQ), [value]);
  };
  const popup = emergencyQ && popupMode && (
    <EmergencyPopup
      key={label}
      mode={popupMode}
      question={withEmergencyAnswers(emergencyQ)}
      hotlines={hotlines}
      busy={isPending}
      onAnswer={onPopupAnswer}
      onContinue={() => setDismissed(label)}
    />
  );
  const cardTitle = style.title;

  if (popup || (v2 && type === 'emergency')) {
    return (
      <div ref={pin.holderRef} className="mt-3">
        {popup}
        {!popup && (
          <EmergencyBox
            question={soft && !isPlaceholderData ? question : undefined}
            hotlines={hotlines}
            soft={soft}
            busy={isPending}
            onAnswer={(option) => answer([option.label])}
            onSkip={soft && !isPlaceholderData ? skipEmergency : undefined}
          />
        )}
        {pin.pinned && !popup && (
          <div className={PINNED}>
            <PinnedNumbers hotlines={hotlines} />
            {soft && !isPlaceholderData && (
              <Button
                variant="link"
                type="button"
                className="h-auto min-h-11 justify-start text-left text-sm font-semibold whitespace-normal text-red-700 underline"
                data-testid="pinned-emergency-question"
                onClick={() => window.scrollTo({ top: 0 })}
              >
                {question.text}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }
  const hotline =
    Boolean(emergencyQ) && !isUrgencyAnswered(params.get('urgency'));

  if (!v2) {
    return (
      <div className="mt-3 flex flex-col gap-3">
        {hotline && <EmergencyBox hotlines={hotlines} soft={soft} />}
        <AddMoreLine noted={noted} onSubmit={submitOther} />
      </div>
    );
  }

  return (
    <div
      ref={pin.holderRef}
      className="mt-3 flex flex-col gap-3"
      style={{ height: pin.height }}
    >
      {hotline && <EmergencyBox hotlines={hotlines} soft={soft} />}
      <div className={cn(pin.pinned && PINNED)}>
        {pin.pinned && hotline && <PinnedNumbers hotlines={hotlines} />}
        <section
          aria-label="Refine your search"
          aria-busy={isPending}
          className={cn(
            'flex flex-col gap-2 rounded-lg border p-3 md:gap-3 md:p-4',
            collapsed && 'max-md:py-0',
            style.card,
            isPending && 'opacity-70',
          )}
          data-type={type}
          data-question={question.id}
          data-testid="search-refine-question"
        >
          <Button
            variant="ghost"
            type="button"
            aria-expanded={!collapsed}
            className="h-auto min-h-11 justify-between gap-2 px-0 text-left font-normal whitespace-normal hover:bg-transparent md:hidden"
            onClick={pin.toggle}
          >
            <span className={cn('text-sm font-semibold', style.label)}>
              {cardTitle || 'Refine your search'}
            </span>
            <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-sm font-medium">
              {collapsed ? 'Show' : 'Hide'}
              <ChevronDown
                className={cn('size-4', !collapsed && 'rotate-180')}
                aria-hidden="true"
              />
            </span>
          </Button>
          {cardTitle && (
            <p
              className={cn(
                'hidden text-sm font-semibold md:block',
                style.label,
              )}
            >
              {cardTitle}
            </p>
          )}
          <div
            className={cn(
              'flex flex-col gap-2 md:gap-3',
              collapsed && 'hidden md:flex',
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-x-2">
              <div className="min-w-0 flex-1">
                <h2
                  ref={questionRef}
                  id="refine-question"
                  aria-describedby={question.multi ? 'refine-hint' : undefined}
                  tabIndex={-1}
                  className="text-base font-semibold outline-none md:text-xl"
                >
                  {question.text}
                </h2>
                {question.multi && (
                  <p id="refine-hint" className="text-muted-foreground text-sm">
                    Pick all that fit.
                  </p>
                )}
              </div>
            </div>
            <div
              role="group"
              aria-labelledby="refine-question"
              className="grid grid-cols-2 gap-2 md:flex md:flex-wrap"
            >
              {shownAnswers.map((option) => {
                const on = picks.includes(option.label);
                return (
                  <OptionCard
                    key={option.label}
                    description={option.description}
                    className={cn(style.button, on && PICKED)}
                  >
                    <button
                      type="button"
                      disabled={isPending}
                      aria-pressed={question.multi ? on : undefined}
                      className={cn(
                        'group flex min-h-11 w-full cursor-pointer rounded-lg bg-transparent py-2 pr-12 pl-3 text-left text-sm font-medium',
                        question.multi
                          ? 'items-center gap-2'
                          : 'flex-col items-start justify-center',
                      )}
                      onClick={() =>
                        question.multi
                          ? toggle(option.label)
                          : answer([option.label])
                      }
                    >
                      {question.multi && <PickMark on={on} />}
                      <span className="flex min-w-0 flex-1 flex-col">
                        {option.label}
                        <OptionCount count={option.keeps} />
                      </span>
                    </button>
                  </OptionCard>
                );
              })}
              {hiddenCount > 0 && (
                <Button
                  variant="link"
                  type="button"
                  className="h-auto min-h-11 justify-self-start px-1 text-sm font-semibold underline"
                  data-testid="show-more-options"
                  onClick={() => setShowAll(true)}
                >
                  Show more ({hiddenCount})
                </Button>
              )}
              {(!v2 || v2.allow_other) && (
                <OtherBox
                  className="col-span-2"
                  placeholder={
                    v2 ? 'Other: type your own' : 'Tell us in your own words'
                  }
                  onSubmit={submitOther}
                />
              )}
              <p className="sr-only" role="status">
                {picks.length > 0 ? `${picks.length} picked.` : ''}
              </p>
              {v2 && picks.length === 0 && (
                <Button
                  variant="link"
                  type="button"
                  className="text-muted-foreground h-auto min-h-11 justify-self-start px-1 text-sm underline"
                  onClick={() => answer()}
                >
                  Skip
                </Button>
              )}
              {picks.length > 0 && (
                <Button
                  type="button"
                  disabled={isPending}
                  className="col-span-2 h-auto min-h-11 rounded-lg px-5 text-sm font-semibold"
                  data-testid="refine-continue"
                  onClick={() => answer(picks)}
                >
                  Continue
                </Button>
              )}
            </div>
            <p className="text-sm empty:hidden" role="status">
              {noted}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
