'use client';

import {
  atom,
  type PrimitiveAtom,
  useAtom,
  useAtomValue,
  useSetAtom,
} from 'jotai';
import { ArrowUp, Check, Info } from 'lucide-react';
import {
  type MutableRefObject,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import {
  HEADER_ID,
  HEADER_OUT_ATTRIBUTE,
} from '@/app/(app)/shared/lib/constants';
import { SEARCH_INPUT_ID } from '@/app/(app)/shared/lib/constants';
import { cn } from '@/app/(app)/shared/lib/utils';

import { scrollToQuestionTop } from '../utils/scroll-to-question';
import { trackQuestionAnswered, trackQuestionShown } from '../v2/v2-analytics';
import { DialButton } from './dial-button';
import { EmergencyBox } from './emergency-box';
import { QuestionSkeleton } from './question-skeleton';
import { newSearchNavigationsAtom } from '../v2/results-loading';
import { useMeasuredBreakpoint } from '@/app/(app)/shared/hooks/use-breakpoint';

import { useCrisis } from '../v2/use-crisis';
import { withShortAreaName } from '../v2/need-tier1-names';

import {
  refineQuestionOf,
  styleOf,
  useAnswerBack,
  useCrisisTextCheck,
  useNeedLabels,
  useV2Navigate,
  useV2Search,
  useV2Url,
  type V2Question,
  skippedQuestionAtom,
} from '../v2/use-v2-search';
import { AnswersBox, BackButton } from './answer-back';
import {
  cardWording,
  goesAboveResults,
  questionSlotOf,
  type QuestionSlot,
  BLOCKING_OPTION_LIMIT,
  countTone,
  followUpSafety,
  optionDescription,
  otherChanges,
  pinsToTop,
  type AnswerHow,
  type V2Changes,
  visibleOptions,
  withEmergencyAnswers,
  nothingFitsOf,
} from '../v2/v2-contract';

import { preselectedLabels, type Answer } from '../v2/question-types';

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
const questionScrolledPastAtom = atom(false);

export function NothingFitsCard({
  onSubmit,
  className,
}: {
  onSubmit: (text: string) => void;
  className?: string;
}) {
  const { t } = useTranslation('common');
  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-lg border bg-white px-3 py-3',
        className,
      )}
      data-testid="refine-nothing-fits"
    >
      <p className="text-sm font-semibold">
        {t('v2_nothing_fits', 'Tell us what you are looking for')}
      </p>
      <OtherBox
        placeholder={t('v2_other_own', 'Other: type your own')}
        onSubmit={onSubmit}
      />
      <p className="text-sm" data-testid="refine-phone-line">
        {t('v2_or_call', 'Or call')}{' '}
        <DialButton
          number="211"
          className="font-semibold underline"
          testId="refine-call-211"
        >
          211
        </DialButton>
      </p>
    </div>
  );
}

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

const BLOCKING_CARD = 'border-blue-600 bg-blue-200';

const QUIET = {
  card: 'border-blue-200 bg-blue-50',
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
  standard: QUIET,
  subtle: QUIET,
  none: QUIET,
};

type PickState = { id?: string; labels: string[] };
const refinePicksAtom = atom<PickState>({ labels: [] });
const refineShowAllAtom = atom<string | undefined>(undefined);

export function useAnswerPicks(
  questionId?: string,
  initial: readonly string[] = [],
  shared?: PrimitiveAtom<PickState>,
) {
  const [own] = useState(() => atom<PickState>({ labels: [] }));
  const [state, setState] = useAtom(shared ?? own);
  const picks = state.id === questionId ? state.labels : [...initial];
  const toggle = (label: string) =>
    setState((prev) => {
      const labels = prev.id === questionId ? prev.labels : [...initial];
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
      ...(o.preselected && { preselected: true }),
    })),
  };
}

export const valueOfLabel = (q: V2Question, label: string) =>
  q.options.find((o) => o.label === label)?.value ?? label;

const refineCollapsedAtom = atom<boolean | null>(null);
const PIN_TOP = 48;
const PINNED =
  'fixed inset-x-0 z-30 flex max-h-[calc(100dvh-8rem)] flex-col gap-1 overflow-y-auto overscroll-contain border-b bg-white px-2.5 py-1 shadow-sm transition-[top] duration-200 print:hidden';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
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
      if (!holder?.getClientRects().length) return;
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
  ): Promise<Pick<V2Changes, 'crisis' | 'urgency'> | null> => {
    const mayKeep = followUpSafety(seen, false).crisis !== null;
    if (!mayKeep) return followUpSafety(seen, true);
    const queryAtSubmit = urlQuery.current;
    const isCrisis = await checkCrisis(text);
    if (urlQuery.current !== queryAtSubmit) return null;
    return followUpSafety(seen, isCrisis);
  };
}

const CRISIS_SIDE_BREAKPOINT = 768;

function useScrolledPast(holderRef: MutableRefObject<HTMLDivElement | null>) {
  const [scrolledPast, setScrolledPast] = useAtom(questionScrolledPastAtom);
  const [holder, setHolder] = useState<HTMLDivElement | null>(null);
  const [keptHeight, setKeptHeight] = useState<number>();
  const ref = useCallback(
    (element: HTMLDivElement | null) => {
      holderRef.current = element;
      setHolder(element);
    },
    [holderRef],
  );
  const watch = useCallback(
    (watching: boolean) => {
      if (!holder || !watching) return;
      let past = false;
      const observer = new IntersectionObserver(([entry]) => {
        const next = !entry.isIntersecting;
        if (next === past) return;
        past = next;
        if (next) setKeptHeight(holder.offsetHeight);
        setScrolledPast(next);
      });
      observer.observe(holder);
      return () => {
        observer.disconnect();
        setScrolledPast(false);
      };
    },
    [holder, setScrolledPast],
  );
  return { ref, watch, scrolledPast, keptHeight };
}

type QuestionPlace = 'a' | 'b';
let chosenPlace: QuestionPlace = 'a';

function questionPlaceOf(requested: string | null): QuestionPlace {
  if (typeof window !== 'undefined' && (requested === 'a' || requested === 'b'))
    chosenPlace = requested;
  return chosenPlace;
}

function dockTopOf(anchor: HTMLElement) {
  for (let el = anchor.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if (overflowY === 'auto' || overflowY === 'scroll')
      return el.getBoundingClientRect().top;
  }
  return (
    document.getElementById(HEADER_ID)?.getBoundingClientRect().bottom ?? 0
  );
}

function QuestionPlaceholder() {
  return (
    <div
      aria-hidden
      data-testid="question-placeholder"
      className="h-11 rounded-lg border border-dashed border-slate-300 lg:mt-0"
    />
  );
}

function DockedQuestionBar({
  title,
  anchorRef,
  onBack,
}: {
  title: string;
  anchorRef: MutableRefObject<HTMLDivElement | null>;
  onBack: () => void;
}) {
  const [box, setBox] = useState({ top: 0, left: 0, width: 0 });
  useEffect(() => {
    const read = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const { left, width } = anchor.getBoundingClientRect();
      const top = Math.max(0, dockTopOf(anchor));
      setBox((prev) =>
        prev.top === top && prev.left === left && prev.width === width
          ? prev
          : { top, left, width },
      );
    };
    read();
    window.addEventListener('scroll', read, { passive: true, capture: true });
    window.addEventListener('resize', read);
    return () => {
      window.removeEventListener('scroll', read, { capture: true });
      window.removeEventListener('resize', read);
    };
  }, [anchorRef]);
  return (
    <div
      data-testid="question-dock"
      className="fixed z-30 flex items-center gap-1 rounded-lg border bg-white px-2 shadow-sm print:hidden"
      style={box}
    >
      <BackButton disabled={false} onClick={onBack} />
      <p className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</p>
    </div>
  );
}

export function SearchRefineQuestion({
  slot = 'side',
}: {
  slot?: QuestionSlot;
}) {
  const { data, isFetching, isPlaceholderData, query: label } = useV2Search();
  const {
    refine,
    params,
    crisis,
    needs,
    notNeeded,
    unanswered,
    foreignUrgency,
  } = useV2Url();
  const { t } = useTranslation('common');
  const { answer: answerWrite, write, isPending: isWriting } = useV2Navigate();
  const followUp = useFollowUpSafety();
  const writeAnswer: typeof answerWrite = (q, picked, extra, how) => {
    trackQuestionAnswered(q, picked);
    answerWrite(q, picked, extra, how);
  };
  const { canGoBack, answered, back, clearAnswers } = useAnswerBack();
  const [fold, setCollapsed] = useAtom(refineCollapsedAtom);
  const collapsed = fold ?? false;
  const setFlagged = useSetAtom(flaggedAtom);
  const { view, emergencyQ } = useCrisis();
  const needLabels = useNeedLabels(data);
  const wide = useMeasuredBreakpoint(CRISIS_SIDE_BREAKPOINT);
  const skipped = useAtomValue(skippedQuestionAtom);
  const v2 = refineQuestionOf(
    data,
    params.get('urgency'),
    view !== 'medium' && emergencyQ ? (crisis ?? 'unanswered') : crisis,
    skipped && skipped.query === label ? skipped.id : undefined,
  );
  const isPending = isFetching || isWriting;
  const blocking = v2 !== undefined && goesAboveResults(v2, view !== 'none');
  const beside = v2 !== undefined && !blocking;
  const aboveWhenWide = view === 'medium' || blocking;
  const above = wide !== false && aboveWhenWide;
  const pin = usePhonePin(collapsed, setCollapsed);
  const {
    ref: holderRef,
    watch,
    scrolledPast,
    keptHeight,
  } = useScrolledPast(pin.holderRef);
  const current = questionSlotOf({
    blocking,
    crisisPrompt: view === 'medium',
    scrolledPast,
    wide,
  });
  const unmeasured = wide === undefined && aboveWhenWide;
  const hiddenWhenWide = unmeasured && slot === 'side';
  const cssSlot = unmeasured
    ? slot === 'above'
      ? 'max-md:hidden'
      : 'md:hidden'
    : undefined;
  const mine = slot === 'above' ? above : !(wide && current === 'above');
  const owner = !unmeasured && slot === (above ? 'above' : 'side');
  const movedAway = slot === 'above' && wide === true && current === 'side';
  const shownHere = mine && !movedAway;
  const shownHereRef = useRef(shownHere);
  shownHereRef.current = shownHere;
  const watching = slot === 'above' && mine;
  useEffect(() => watch(watching), [watch, watching]);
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
      !owner ||
      !v2 ||
      view !== 'none' ||
      isPlaceholderData ||
      shownIds.current.has(v2.id)
    )
      return;
    shownIds.current.add(v2.id);
    trackQuestionShown(v2);
  }, [owner, v2?.id, view, isPlaceholderData]);
  const { picks, toggle } = useAnswerPicks(
    question.id,
    preselectedLabels(question),
    refinePicksAtom,
  );
  const [shownAllId, setShownAllId] = useAtom(refineShowAllAtom);
  const showAll = shownAllId === question.id;
  const foldsOther = beside && v2.allow_other && !showAll;
  const { shown: shownAnswers, hidden: hiddenCount } = visibleOptions(
    { id: v2?.id, placement: v2?.placement },
    question.answers.map((a) => ({ ...a, value: a.value ?? a.label })),
    showAll,
    blocking ? BLOCKING_OPTION_LIMIT : undefined,
  );
  const [noted, setNoted] = useState('');
  const quiet = !v2 || styleOf(v2) === 'subtle';
  useEffect(() => {
    if (!mine || (unmeasured && slot === 'above')) return;
    if (quiet && !blocking && window.matchMedia(PHONE_QUERY).matches) {
      setCollapsed(true);
      return;
    }
    if (!pin.pinned) setCollapsed(false);
  }, [question.id]);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const lastQuestionId = useRef(question.id);
  useEffect(() => {
    if (lastQuestionId.current === question.id) return;
    lastQuestionId.current = question.id;
    if (shownHereRef.current) scrollToQuestionTop(pin.holderRef.current);
  }, [question.id]);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    questionRef.current?.focus({ preventScroll: true });
    const holder = pin.holderRef.current;
    if (holder && holder.getBoundingClientRect().top < 0) {
      const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
      holder.scrollIntoView({
        block: 'start',
        behavior: reduced ? 'auto' : 'smooth',
      });
    }
  }, [question.id]);

  const newSearchPending = useAtomValue(newSearchNavigationsAtom) > 0;
  const freshLabel = useRef(label);
  if (data && !isPlaceholderData) freshLabel.current = label;

  const place = questionPlaceOf(params.get('qplace'));
  const docked = slot === 'side' && wide === true && blocking && mine;
  const reserved =
    slot === 'side' &&
    wide === true &&
    blocking &&
    !mine &&
    view !== 'medium' &&
    place === 'a';

  if (!label || refine) return null;
  if (reserved) return data ? <QuestionPlaceholder /> : null;
  if (!mine) return null;
  if (slot === 'side' && above && newSearchPending) return null;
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
      { needs, notNeeded, unanswered },
    );
    void followUp(text, {
      crisis,
      urgency: params.get('urgency'),
      foreignUrgency,
    }).then((safety) => {
      if (!safety) {
        setNoted('');
        return;
      }
      write({ ...changes, ...safety }, undefined, undefined, [
        { value: '', label: text },
      ]);
    });
  };
  const answer = (labels: string[] = [], how: AnswerHow = 'skip') => {
    if (!v2) return;
    setNoted('');
    moveFocus.current = true;
    writeAnswer(
      v2,
      labels.map((l) => valueOfLabel(v2, l)),
      {},
      how,
    );
  };
  const canSayNone =
    v2 !== undefined &&
    v2.none_of_these &&
    v2.options.some((o) => o.parameter === 'needs');
  const nothingFits = nothingFitsOf(v2, needs, notNeeded);
  const noDangerLabel = t('v2_crisis_okay', 'No, show me normal results');
  const skipEmergency = () => {
    if (!emergencyQ) return;
    moveFocus.current = true;
    trackQuestionAnswered(emergencyQ, []);
    write({ crisis: 'no' }, undefined, true, [
      { value: '', label: noDangerLabel },
    ]);
  };
  const yesNow = () => {
    if (!emergencyQ) return;
    moveFocus.current = true;
    const emergency = withEmergencyAnswers(emergencyQ);
    writeAnswer(emergency, ['U-0']);
  };

  const goBack = () => {
    if (!canGoBack) {
      document.getElementById(SEARCH_INPUT_ID)?.focus();
      return;
    }
    moveFocus.current = true;
    back();
  };
  const clearAll = () => {
    moveFocus.current = true;
    clearAnswers();
  };

  if (movedAway) {
    return (
      <div
        ref={holderRef}
        className="mt-3 lg:mt-0"
        style={{ height: keptHeight }}
      >
        <DockedQuestionBar
          title={withShortAreaName(question, (code) => needLabels.get(code))}
          anchorRef={pin.holderRef}
          onBack={goBack}
        />
      </div>
    );
  }

  if (view === 'medium') {
    return (
      <div className={cn('mt-3', cssSlot)}>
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
                label: noDangerLabel,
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
      <>
        {answered && (
          <AnswersBox
            className={cn('mt-3 lg:mt-0', QUESTION_STYLES.none.card)}
            canGoBack={canGoBack}
            onBack={goBack}
            onClear={clearAll}
          />
        )}
        {nothingFits && (
          <NothingFitsCard className="mt-3 lg:mt-0" onSubmit={submitOther} />
        )}
      </>
    );
  }

  const folded = collapsed && !wide;
  const title = withShortAreaName(question, (code) => needLabels.get(code));
  const titleId = `refine-question-${slot}`;
  const foldsOnPhone = fold === null && quiet;

  return (
    <div
      ref={holderRef}
      className={cn(
        'mt-3 flex flex-col gap-3 lg:mt-0',
        unmeasured && slot === 'above' && 'max-md:hidden',
      )}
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
            'flex flex-col gap-2 rounded-lg border px-2 py-3 md:gap-3 md:p-4',
            docked && 'question-expand',
            docked && place === 'a' && '[--question-from:2.75rem]',
            beside && 'py-2 md:gap-2 md:py-3',
            folded && 'py-0 lg:pb-0',
            foldsOnPhone && 'max-md:py-0',
            type === 'emergency' || beside ? style.card : BLOCKING_CARD,
            isPending && 'opacity-70',
          )}
          data-type={type}
          data-question={question.id}
          data-testid={
            hiddenWhenWide ? 'refine-question-title' : 'search-refine-question'
          }
        >
          <div
            data-sticky-top
            className={cn(
              docked
                ? 'sr-only'
                : 'flex items-start gap-1 lg:sticky lg:top-0 lg:z-20 lg:-mx-[17px] lg:-mt-[17px] lg:rounded-t-lg lg:border lg:border-inherit lg:bg-white lg:px-[17px] lg:py-1',
              folded && !docked && 'lg:rounded-b-lg lg:border-b-0',
            )}
          >
            <BackButton
              className="mt-[11px] -ml-2 md:-ml-4"
              disabled={false}
              onClick={goBack}
            />
            <h2
              ref={questionRef}
              id={titleId}
              tabIndex={-1}
              className="min-w-0 flex-1 outline-none"
            >
              <Button
                variant="ghost"
                type="button"
                disabled={wide}
                aria-expanded={wide ? undefined : !folded}
                className="h-auto min-h-11 w-full justify-between gap-2 px-0 text-left whitespace-normal hover:bg-transparent disabled:opacity-100"
                data-testid="refine-toggle"
                onClick={pin.toggle}
              >
                <span
                  className={cn(
                    'min-w-0 text-lg font-semibold',
                    beside && 'text-sm',
                  )}
                >
                  {title}
                </span>
              </Button>
            </h2>
          </div>
          <div
            className={cn(
              'flex flex-col gap-2 md:gap-3',
              folded && 'hidden',
              hiddenWhenWide && 'md:hidden',
              foldsOnPhone && 'max-md:hidden',
            )}
          >
            <div
              role="group"
              aria-labelledby={titleId}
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
                        'group flex min-h-11 w-full cursor-pointer rounded-lg bg-transparent py-2 pr-12 pl-2 text-left text-base font-medium',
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
                      </span>
                    </button>
                  </OptionCard>
                );
              })}
              {(hiddenCount > 0 || foldsOther) && (
                <Button
                  variant="link"
                  type="button"
                  className="h-auto min-h-11 self-start px-1 text-sm font-semibold underline"
                  data-testid="show-more-options"
                  onClick={() => setShownAllId(question.id)}
                >
                  {hiddenCount > 0 ? `Show more (${hiddenCount})` : 'Show more'}
                </Button>
              )}
              {(!v2 || v2.allow_other) && !foldsOther && (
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
                <div className="flex items-center justify-between gap-2">
                  <Button
                    variant="link"
                    type="button"
                    className="text-muted-foreground h-auto min-h-11 px-1 text-sm underline"
                    onClick={() => answer()}
                  >
                    Skip
                  </Button>
                  {canSayNone && (
                    <Button
                      variant="outline"
                      type="button"
                      disabled={isPending}
                      className="border-control-border h-auto min-h-11 rounded-lg bg-white px-4 text-sm font-semibold"
                      data-testid="refine-none"
                      onClick={() => answer([], 'none')}
                    >
                      None of these
                    </Button>
                  )}
                </div>
              )}
            </div>
            <p className="text-sm empty:hidden" role="status">
              {noted}
            </p>
          </div>
          {picks.length > 0 && !folded && (
            <div
              className={cn(
                'sticky bottom-[calc(max(1rem,env(safe-area-inset-bottom))+4.5rem)] z-20 -mx-3 -mb-3 rounded-b-lg border-t bg-white px-3 py-2 md:bottom-0 md:-mx-4 md:-mb-4 md:px-4',
                pin.pinned && 'bottom-0',
                hiddenWhenWide && 'md:hidden',
                foldsOnPhone && 'max-md:hidden',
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
