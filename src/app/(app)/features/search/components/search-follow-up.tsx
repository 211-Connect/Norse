'use client';

import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { ArrowUp, Check, ChevronDown, ChevronLeft, Info } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { useBreakpoint } from '@/app/(app)/shared/hooks/use-breakpoint';

import { Button } from '@/app/(app)/shared/components/ui/button';
import {
  HEADER_ID,
  HEADER_OUT_ATTRIBUTE,
} from '@/app/(app)/shared/lib/constants';
import { cn } from '@/app/(app)/shared/lib/utils';

import { trackQuestionAnswered, trackQuestionShown } from '../v2/v2-analytics';
import { NOT_CRISIS_BUTTON, EmergencyBox } from './emergency-box';
import { QuestionSkeleton } from './question-skeleton';
import { newSearchNavigationsAtom } from '../v2/results-loading';
import { ResultsPlaceStep } from './results-place-step';
import { hasSavedLocation } from '../v2/guide-rules';
import { useCrisis } from '../v2/use-crisis';
import {
  searchCoordinatesAtom,
  searchLocationAtom,
  searchRegionAtom,
} from '@/app/(app)/shared/store/search';

import {
  refineQuestionOf,
  styleOf,
  useAnswerBack,
  useCrisisTextCheck,
  useV2Navigate,
  useV2Search,
  useV2Url,
  type V2Question,
} from '../v2/use-v2-search';
import {
  cardWording,
  countTone,
  followUpSafety,
  optionDescription,
  otherChanges,
  pinsToTop,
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
  button: 'border-orange-400 text-orange-900 bg-white',
};
const QUIET = {
  card: 'border-primary/30 bg-primary/10',
  label: 'text-primary',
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
  'fixed inset-x-0 z-30 flex max-h-[calc(100dvh-8rem)] flex-col gap-1 overflow-y-auto overscroll-contain border-b bg-white px-2.5 py-1 shadow-sm transition-[top] duration-200 print:hidden';

function BackChevron({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation('common');
  return (
    <Button
      variant="ghost"
      size="icon"
      type="button"
      aria-label={t('search.previous_question')}
      className="text-primary hover:bg-primary/10 -ml-2 size-11 shrink-0 self-start rounded-full"
      data-testid="refine-back"
      onClick={onClick}
    >
      <ChevronLeft className="size-5" aria-hidden="true" />
    </Button>
  );
}

function AddMoreLine({
  noted,
  onSubmit,
  onBack,
}: {
  noted: string;
  onSubmit: (text: string) => void;
  onBack?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation('common');
  return (
    <div
      className="border-primary/30 bg-primary/10 flex flex-col gap-2 rounded-lg border px-3"
      data-testid="search-refine-question"
      data-question="done"
    >
      <div className="flex items-center gap-1">
        {onBack && <BackChevron onClick={() => onBack()} />}
        <Button
          variant="link"
          type="button"
          aria-expanded={open}
          aria-controls="add-more-box"
          className="h-auto min-h-11 min-w-0 flex-1 justify-between gap-2 px-0 text-left text-sm font-semibold whitespace-normal no-underline"
          onClick={() => setOpen((v) => !v)}
        >
          {t('v2_add_more', 'Add more about your situation')}
          <ChevronDown
            className={cn('size-4 shrink-0', open && 'rotate-180')}
            aria-hidden="true"
          />
        </Button>
      </div>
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
const SCROLL_STEP = 4;

function nextHeaderOut(
  state: { scrollY: number; headerOut: boolean },
  pinned: boolean,
  scrollY: number,
) {
  if (!pinned) return false;
  if (scrollY > state.scrollY + SCROLL_STEP) return true;
  if (scrollY < state.scrollY - SCROLL_STEP) return false;
  return state.headerOut;
}

function usePhonePin(
  collapsed: boolean,
  setCollapsed: (next: boolean) => void,
) {
  const holderRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const [height, setHeight] = useState<number>();
  const [top, setTop] = useState(PIN_TOP);
  const live = useRef({
    pinned,
    collapsed,
    before: false,
    openedAt: 0,
    scrollY: 0,
    headerOut: false,
  });
  live.current.pinned = pinned;
  live.current.collapsed = collapsed;

  useEffect(() => {
    const phone = window.matchMedia(PHONE_QUERY);
    const read = () => {
      const holder = holderRef.current;
      if (!holder) return;
      const state = live.current;
      const next =
        phone.matches && pinsToTop(holder.getBoundingClientRect(), PIN_TOP);
      const headerOut = nextHeaderOut(state, next, window.scrollY);
      state.scrollY = window.scrollY;
      state.headerOut = headerOut;
      document.documentElement.toggleAttribute(HEADER_OUT_ATTRIBUTE, headerOut);
      setTop(
        headerOut
          ? PIN_TOP
          : Math.max(
              PIN_TOP,
              document.getElementById(HEADER_ID)?.offsetHeight ?? 0,
            ),
      );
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
      document.documentElement.removeAttribute(HEADER_OUT_ATTRIBUTE);
    };
  }, [setCollapsed]);

  const toggle = () => {
    live.current.openedAt = window.scrollY;
    setCollapsed(!collapsed);
  };
  return { holderRef, pinned, height, top, toggle };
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

function CrisisSide({ onNotCrisis }: { onNotCrisis: () => void }) {
  const { t } = useTranslation('common');
  const wide = useBreakpoint(768);
  const { placeBlocked } = useV2Search();
  const { params } = useV2Url();
  const searchLocation = useAtomValue(searchLocationAtom);
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const located = hasSavedLocation({
    urlLocation: params.get('location'),
    urlCoords: params.get('coords'),
    searchLocation,
    searchCoordinates,
    searchRegion,
  });
  if (!wide) return null;
  return (
    <div
      className="mt-3 hidden flex-col gap-3 md:flex"
      data-testid="crisis-side"
    >
      {!located && !placeBlocked && (
        <ResultsPlaceStep
          heading={t(
            'v2_crisis_add_location',
            'Add your location for help near you',
          )}
          description={null}
        />
      )}
      <Button
        variant="outline"
        type="button"
        className={NOT_CRISIS_BUTTON}
        data-testid="crisis-not-crisis-side"
        onClick={onNotCrisis}
      >
        {t('v2_crisis_not_crisis', 'Not in a crisis? See regular results')}
      </Button>
    </div>
  );
}

export function SearchRefineQuestion() {
  const { data, isFetching, isPlaceholderData, query: label } = useV2Search();
  const { refine, params, asked, needs, passedNeeds, foreignUrgency } =
    useV2Url();
  const { t } = useTranslation('common');
  const { answer: answerWrite, write, isPending: isWriting } = useV2Navigate();
  const followUp = useFollowUpSafety();
  const writeAnswer: typeof answerWrite = (q, picked, extra) => {
    trackQuestionAnswered(q, picked);
    answerWrite(q, picked, extra);
  };
  const [collapsed, setCollapsed] = useAtom(refineCollapsedAtom);
  const setFlagged = useSetAtom(flaggedAtom);
  const { view, emergencyQ, leave } = useCrisis();
  const askedForNext =
    view === 'none' && emergencyQ ? [...asked, emergencyQ.id] : asked;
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
    if (
      !v2 ||
      view !== 'none' ||
      isPlaceholderData ||
      shownIds.current.has(v2.id)
    )
      return;
    shownIds.current.add(v2.id);
    trackQuestionShown(v2);
  }, [v2?.id, view, isPlaceholderData]);
  const { picks, toggle } = useAnswerPicks(question.id);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [question.id]);
  const { shown: shownAnswers, hidden: hiddenCount } = visibleOptions(
    { id: v2?.id, placement: v2?.placement },
    question.answers.map((a) => ({ ...a, value: a.value ?? a.label })),
    showAll,
  );
  const [noted, setNoted] = useState('');
  const { canGoBack, back } = useAnswerBack();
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

  const newSearchPending = useAtomValue(newSearchNavigationsAtom) > 0;
  const freshLabel = useRef(label);
  if (data && !isPlaceholderData) freshLabel.current = label;

  if (!label || refine) return null;
  if (
    newSearchPending ||
    (isFetching &&
      (!data || (isPlaceholderData && freshLabel.current !== label)))
  )
    return <QuestionSkeleton />;
  if (!data) return null;
  const type: keyof typeof QUESTION_STYLES = v2 ? styleOf(v2) : 'none';
  const style = QUESTION_STYLES[type];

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
    }).then((safety) => {
      if (!safety) {
        setNoted('');
        return;
      }
      write({ ...changes, ...safety });
    });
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
  const yesNow = () => {
    if (!emergencyQ) return;
    moveFocus.current = true;
    const emergency = withEmergencyAnswers(emergencyQ);
    writeAnswer(emergency, ['U-0'], {
      asked: asked.filter((id) => id !== emergency.id),
    });
  };

  if (view === 'high') return <CrisisSide onNotCrisis={leave} />;

  if (view === 'medium') {
    return (
      <div className="mt-3">
        <EmergencyBox
          soft
          prompt={{
            title: t(
              'v2_crisis_prompt',
              'Are you or someone else in danger right now?',
            ),
            actions: [
              {
                label: t('v2_crisis_yes_now', 'Yes, someone is in danger'),
                testId: 'crisis-yes-now',
                onClick: yesNow,
              },
              {
                label: t('v2_crisis_okay', 'No, show me normal results'),
                testId: 'crisis-okay',
                onClick: skipEmergency,
              },
            ],
          }}
        />
      </div>
    );
  }

  if (!v2) {
    return (
      <div className="mt-3 flex flex-col gap-3">
        <AddMoreLine
          noted={noted}
          onSubmit={submitOther}
          onBack={canGoBack ? back : undefined}
        />
      </div>
    );
  }

  return (
    <div
      ref={pin.holderRef}
      className="mt-3 flex flex-col gap-3 lg:mt-0"
      style={{ height: pin.height }}
    >
      <div
        className={cn(pin.pinned && PINNED)}
        style={pin.pinned ? { top: pin.top } : undefined}
      >
        <section
          aria-label="Refine your search"
          aria-busy={isPending}
          className={cn(
            'flex flex-col gap-2 rounded-lg border p-3 md:gap-3 md:p-4',
            collapsed && 'py-0 lg:pb-0',
            style.card,
            isPending && 'opacity-70',
          )}
          data-type={type}
          data-question={question.id}
          data-testid="search-refine-question"
        >
          <div
            className={cn(
              'flex items-start gap-1 lg:sticky lg:top-0 lg:z-20 lg:-mx-[17px] lg:-mt-[17px] lg:rounded-t-lg lg:border lg:border-inherit lg:bg-white lg:px-[17px] lg:py-1',
              collapsed && 'lg:rounded-b-lg lg:border-b-0',
            )}
          >
            {canGoBack && <BackChevron onClick={() => back()} />}
            <h2
              ref={questionRef}
              id="refine-question"
              aria-describedby={question.multi ? 'refine-hint' : undefined}
              tabIndex={-1}
              className="min-w-0 flex-1 outline-none"
            >
              <Button
                variant="ghost"
                type="button"
                aria-expanded={!collapsed}
                className="h-auto min-h-11 w-full justify-between gap-2 px-0 text-left whitespace-normal hover:bg-transparent"
                data-testid="refine-toggle"
                onClick={pin.toggle}
              >
                <span className="min-w-0 text-base font-semibold md:text-lg">
                  {question.text}
                </span>
                <span className="flex shrink-0 items-center gap-1 self-start pt-1 text-sm font-medium text-gray-700">
                  {collapsed ? 'Show' : 'Hide'}
                  <ChevronDown
                    className={cn('size-4', !collapsed && 'rotate-180')}
                    aria-hidden="true"
                  />
                </span>
              </Button>
            </h2>
          </div>
          <div
            className={cn(
              'flex flex-col gap-2 md:gap-3',
              collapsed && 'hidden',
            )}
          >
            {question.multi && (
              <p id="refine-hint" className="text-muted-foreground text-sm">
                Pick all that fit.
              </p>
            )}
            <div
              role="group"
              aria-labelledby="refine-question"
              className="flex flex-col gap-2"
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
                  className="h-auto min-h-11 self-start px-1 text-sm font-semibold underline"
                  data-testid="show-more-options"
                  onClick={() => setShowAll(true)}
                >
                  Show more ({hiddenCount})
                </Button>
              )}
              {(!v2 || v2.allow_other) && (
                <OtherBox
                  placeholder={
                    v2
                      ? t('v2_other_own', 'Other: type your own')
                      : t('v2_tell_us', 'Tell us in your own words')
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
                  className="text-muted-foreground h-auto min-h-11 self-start px-1 text-sm underline"
                  onClick={() => answer()}
                >
                  Skip
                </Button>
              )}
            </div>
            <p className="text-sm empty:hidden" role="status">
              {noted}
            </p>
          </div>
          {picks.length > 0 && !collapsed && (
            <div
              className={cn(
                'sticky bottom-[calc(max(1rem,env(safe-area-inset-bottom))+4.5rem)] z-20 -mx-3 -mb-3 rounded-b-lg border-t bg-white px-3 py-2 md:bottom-0 md:-mx-4 md:-mb-4 md:px-4',
                pin.pinned && 'bottom-0',
              )}
              data-testid="refine-footer"
            >
              <Button
                type="button"
                disabled={isPending}
                className="h-auto min-h-11 w-full rounded-lg px-5 text-sm font-semibold"
                data-testid="refine-continue"
                onClick={() => answer(picks)}
              >
                Continue
              </Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
