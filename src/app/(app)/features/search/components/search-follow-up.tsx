'use client';

import { QUESTION_PINNED_ATTRIBUTE } from '@/app/(app)/shared/lib/constants';
import {
  atom,
  type PrimitiveAtom,
  useAtom,
  useAtomValue,
  useSetAtom,
} from 'jotai';
import { ArrowUp, Check, Info } from 'lucide-react';
import {
  type ReactNode,
  type Ref,
  type WheelEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { CARD_SURFACE } from '@/app/(app)/shared/components/ui/card';
import { Button } from '@/app/(app)/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@/app/(app)/shared/components/ui/dialog';
import {} from '@/app/(app)/shared/lib/constants';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { cn } from '@/app/(app)/shared/lib/utils';
import { contactNumberOf } from '@/utils/emergency-hotlines';

import { scrollToQuestionTop } from '../utils/scroll-to-question';
import { trackQuestionAnswered, trackQuestionShown } from '../v2/v2-analytics';
import { DialButton } from './dial-button';
import { EmergencyBox } from './emergency-box';
import { QuestionSkeleton } from './question-skeleton';
import {
  newSearchNavigationsAtom,
  useWaitSkeleton,
} from '../v2/results-loading';
import { useViewMode } from '@/app/(app)/shared/context/view-mode-provider';
import { useMeasuredBreakpoint } from '@/app/(app)/shared/hooks/use-breakpoint';

import { useCrisis } from '../v2/use-crisis';
import {
  answerName,
  shortOptionName,
  shortTitleOf,
  withShortAreaName,
} from '../v2/need-tier1-names';

import {
  refineQuestionOf,
  styleOf,
  useAnswerBack,
  useDangerTextCheck,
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
  startsClosed,
  type QuestionSlot,
  questionSlotOf,
  BLOCKING_OPTION_LIMIT,
  canonicalType,
  countTone,
  followUpSafety,
  optionDescription,
  otherChanges,
  pinsToTop,
  answerChanges,
  nextV2Params,
  type AnswerHow,
  type V2Changes,
  visibleOptions,
  nothingFitsOf,
  questionShapeOf,
  type QuestionShape,
} from '../v2/v2-contract';
import { getStickyOverlap } from '@/app/(app)/shared/lib/scroll-to-result';
import { phoneStackBottom } from '@/app/(app)/shared/lib/sticky-stack';
import { PAGE_SCROLLS_QUERY } from '@/app/(app)/shared/lib/tablet-header';

import {
  preselectedLabels,
  sameLabels,
  type Answer,
} from '../v2/question-types';

export type Question = {
  id: string;
  type?: keyof typeof QUESTION_STYLES;
  text: string;
  why?: string;
  multi?: boolean;
  answers: Answer[];
};
const NO_DANGER: V2Changes = { crisis: 'no' };

export const searchClearedAtom = atom(false);
export const flaggedAtom = atom<string[]>([]);

export function NothingFitsCard({
  onSubmit,
  className,
}: {
  onSubmit: (text: string) => void;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const number = contactNumberOf(useAppConfig()?.contact?.number);
  return (
    <div
      className={cn(CARD_SURFACE, 'flex flex-col gap-2 px-3 py-3', className)}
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
          number={number}
          className="font-semibold underline"
          testId="refine-call-211"
        >
          {number}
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

export const QUESTION_TINT = 'bg-white';

const QUIET = {
  card: '',
  label: 'text-primary',
  button: '',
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

export function AnswersInfo({
  answers,
  className,
}: {
  answers: readonly Pick<Answer, 'label' | 'description'>[];
  className?: string;
}) {
  const { t, i18n } = useTranslation('common');
  const title = t('v2_about_answers', 'About these answers');
  if (!answers.some((a) => a.description)) return null;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          aria-label={title}
          data-testid="answers-info"
          className={cn(
            'text-muted-foreground hover:text-foreground size-11 shrink-0 rounded-full print:hidden',
            className,
          )}
        >
          <Info className="size-6" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        closeLabel={t('call_to_action.close', 'Close')}
        overlayClassName="bg-black/20 backdrop-blur-none"
        flyIn={false}
        className="max-w-sm gap-2 bg-white p-4"
        data-testid="answers-info-popover"
      >
        <DialogTitle className="pr-10 text-base">{title}</DialogTitle>
        <dl className="text-sm">
          {answers.map((answer) => (
            <div key={answer.label} className="py-1.5">
              <dt className="font-semibold">
                {answerName(answer, i18n.language)}
              </dt>
              {answer.description && (
                <dd className="text-muted-foreground">{answer.description}</dd>
              )}
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}

export function OptionCard({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex flex-col rounded-lg border border-gray-300 bg-gray-100 hover:bg-gray-200',
        className,
      )}
      data-testid="option-card"
    >
      {children}
    </div>
  );
}

export const QUESTION_STYLES = {
  emergency: {
    card: 'border-red-700',
    label: 'text-red-700',
    title: '',
    button: 'text-red-700',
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
const PINNED =
  'fixed inset-x-0 z-[29] flex flex-col rounded-b-lg [@media(max-height:560px)]:max-h-[calc(100dvh-8rem)] [@media(max-height:560px)]:overflow-y-auto border border-t-0 bg-white shadow-md animate-in slide-in-from-top-4 fade-in [animation-duration:200ms] motion-reduce:animate-none print:hidden';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

type PinBox = { top: number; left: number; width: number };

function scrollerOf(element: HTMLElement) {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (
      /auto|scroll/.test(overflowY) &&
      node.scrollHeight > node.clientHeight
    ) {
      return node;
    }
  }
  return null;
}

function pinLineOf(element: HTMLElement) {
  return (
    scrollerOf(element)?.getBoundingClientRect().top ??
    getStickyOverlap(document)
  );
}

const WHEEL_LINE_PX = 16;

function wheelDistance(event: WheelEvent<HTMLElement>, scroller: HTMLElement) {
  if (event.deltaMode === 1) return event.deltaY * WHEEL_LINE_PX;
  if (event.deltaMode === 2) return event.deltaY * scroller.clientHeight;
  return event.deltaY;
}

function scrollsInsideBar(event: WheelEvent<HTMLElement>) {
  const bar = event.currentTarget;
  for (
    let node = event.target as HTMLElement | null;
    node;
    node = node.parentElement
  ) {
    if (
      /auto|scroll/.test(getComputedStyle(node).overflowY) &&
      node.scrollHeight > node.clientHeight
    ) {
      return true;
    }
    if (node === bar) return false;
  }
  return false;
}

function passWheelToList(
  event: WheelEvent<HTMLElement>,
  holder: HTMLElement | null,
) {
  if (!holder || event.ctrlKey || scrollsInsideBar(event)) return;
  const scroller = scrollerOf(holder);
  scroller?.scrollBy({ top: wheelDistance(event, scroller) });
}

function useQuestionPin(
  collapsed: boolean,
  setCollapsed: (next: boolean) => void,
) {
  const holderRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const [height, setHeight] = useState<number>();
  const [box, setBox] = useState<PinBox>();
  const live = useRef({ pinned, collapsed, before: false, openedAt: 0 });
  live.current.pinned = pinned;
  live.current.collapsed = collapsed;
  const readRef = useRef(() => {});
  const [phoneLine, setPhoneLine] = useState(0);

  useEffect(() => {
    const phone = window.matchMedia(PAGE_SCROLLS_QUERY);
    const read = () => {
      const holder = holderRef.current;
      if (!holder?.getClientRects().length) return;
      const state = live.current;
      const rect = holder.getBoundingClientRect();
      const line = phone.matches ? phoneStackBottom() : pinLineOf(holder);
      const next = pinsToTop(rect, line);
      if (phone.matches) setPhoneLine(line);
      if (!next && !state.pinned) setHeight(undefined);
      const nextBox =
        next && !phone.matches
          ? { top: line, left: rect.left, width: rect.width }
          : undefined;
      setBox((prev) =>
        prev?.top === nextBox?.top &&
        prev?.left === nextBox?.left &&
        prev?.width === nextBox?.width
          ? prev
          : nextBox,
      );
      if (next !== state.pinned) {
        state.pinned = next;
        if (next) {
          state.before = state.collapsed;
          setHeight((prev) => prev ?? holder.offsetHeight);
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
        Math.abs(rect.top - state.openedAt) > line
      ) {
        setCollapsed(true);
      }
    };
    readRef.current = read;
    read();
    const options = { passive: true, capture: true };
    window.addEventListener('scroll', read, options);
    window.addEventListener('resize', read);
    let frame = 0;
    const readAfterPaint = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    window.addEventListener('scroll', readAfterPaint, options);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', readAfterPaint, options);
      window.removeEventListener('scroll', read, options);
      window.removeEventListener('resize', read);
    };
  }, [setCollapsed]);

  useEffect(() => readRef.current());

  const toggle = () => {
    live.current.openedAt = holderRef.current?.getBoundingClientRect().top ?? 0;
    setCollapsed(!collapsed);
  };
  useEffect(() => {
    if (!pinned) return;
    const root = document.documentElement;
    root.setAttribute(QUESTION_PINNED_ATTRIBUTE, '');
    return () => root.removeAttribute(QUESTION_PINNED_ATTRIBUTE);
  }, [pinned]);

  const style = pinned ? (box ?? { top: phoneLine }) : undefined;
  const onWheel = (event: WheelEvent<HTMLElement>) =>
    passWheelToList(event, holderRef.current);
  return { holderRef, pinned, height, style, toggle, onWheel };
}

const SCROLL_WIDTH_ROUNDING_PX = 1;

const widthOf = (node: HTMLElement) => node.getBoundingClientRect().width;

function naturalWidth(answer: HTMLElement) {
  const name = answer.querySelector<HTMLElement>('[data-answer-name]');
  const hidden = name ? name.scrollWidth - name.clientWidth : 0;
  return widthOf(answer) + hidden + SCROLL_WIDTH_ROUNDING_PX;
}

function makeRoomForFirstAnswer(group: HTMLElement, first?: HTMLElement) {
  const row = group.parentElement!;
  const besideAnswers = widthOf(row) - widthOf(group);
  row.parentElement!.style.flexBasis =
    group.dataset.line && first
      ? `${Math.ceil(naturalWidth(first) + besideAnswers)}px`
      : '';
}

function useClippedInert() {
  const ref = useRef<HTMLDivElement>(null);
  const [clippedCount, setClippedCount] = useState(0);
  useLayoutEffect(() => {
    const group = ref.current;
    if (!group) return;
    const mark = () => {
      const items = Array.from(group.children) as HTMLElement[];
      const clips = getComputedStyle(group).overflowY === 'hidden';
      const firstTop = items[0]?.offsetTop ?? 0;
      let clipped = 0;
      for (const item of items) {
        item.inert = clips && item.offsetTop > firstTop + item.offsetHeight / 2;
        if (item.inert && item.dataset.testid === 'option-card') clipped += 1;
      }
      setClippedCount(clipped);
      makeRoomForFirstAnswer(group, items[0]);
    };
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(group);
    return () => observer.disconnect();
  });
  return [ref, clippedCount] as const;
}

export function useFollowUpSafety() {
  const asksDanger = useDangerTextCheck();
  const urlQuery = useRef<string | null>(null);
  urlQuery.current = useSearchParams()?.get('query') ?? null;
  return async (
    text: string,
    seen: Parameters<typeof followUpSafety>[0],
  ): Promise<Pick<V2Changes, 'crisis' | 'urgency'> | null> => {
    const mayKeep = followUpSafety(seen, false).crisis !== null;
    if (!mayKeep) return followUpSafety(seen, true);
    const queryAtSubmit = urlQuery.current;
    const newTextAsksDanger = await asksDanger(text);
    if (urlQuery.current !== queryAtSubmit) return null;
    return followUpSafety(seen, newTextAsksDanger);
  };
}

function orderPicksFirst<T extends { label: string }>(
  answers: T[],
  picked: string[],
): T[] {
  return [...answers].sort(
    (a, b) =>
      Number(picked.includes(b.label)) - Number(picked.includes(a.label)),
  );
}

const CRISIS_SIDE_BREAKPOINT = 768;

type QuestionPin = ReturnType<typeof useQuestionPin>;

function PinHolder({
  pin,
  className,
  pinnedClassName,
  children,
}: {
  pin: QuestionPin;
  className: string;
  pinnedClassName: ReturnType<typeof cn>;
  children: ReactNode;
}) {
  return (
    <div
      ref={pin.holderRef}
      className={className}
      style={{ height: pin.height }}
    >
      <div
        className={cn(pin.pinned && pinnedClassName)}
        style={pin.style}
        onWheel={pin.pinned ? pin.onWheel : undefined}
        data-pinned={pin.pinned || undefined}
      >
        {children}
      </div>
    </div>
  );
}

function DangerQuestion({
  pin,
  className,
  emergencyQ,
  onYes,
  onNo,
}: {
  pin: QuestionPin;
  className?: string | false;
  emergencyQ?: V2Question;
  onYes: () => void;
  onNo: () => void;
}) {
  const { t } = useTranslation('common');
  const { params, needs, notNeeded, unanswered } = useV2Url();
  const yesChanges = emergencyQ
    ? answerChanges(emergencyQ, ['U-0'], { needs, notNeeded, unanswered })
    : {};
  return (
    <PinHolder
      pin={pin}
      className={cn('mt-3', className)}
      pinnedClassName={cn(PINNED, 'px-2.5 py-1')}
    >
      <EmergencyBox
        soft
        slim={pin.pinned}
        prompt={{
          title: t(
            'v2_crisis_prompt',
            'Are you or someone else in danger right now?',
          ),
          actions: [
            {
              label: t('v2_crisis_yes_now', 'Yes'),
              testId: 'crisis-yes-now',
              params: nextV2Params(params, yesChanges),
              onClick: onYes,
            },
            {
              label: t('v2_crisis_no', 'No'),
              testId: 'crisis-okay',
              params: nextV2Params(params, NO_DANGER),
              onClick: onNo,
            },
          ],
        }}
      />
    </PinHolder>
  );
}

function AnsweredCard({
  answered,
  canGoBack,
  nothingFits,
  onBack,
  onClear,
  onSubmitOther,
}: {
  answered: boolean;
  canGoBack: boolean;
  nothingFits: boolean;
  onBack: () => void;
  onClear: () => void;
  onSubmitOther: (text: string) => void;
}) {
  return (
    <>
      {answered && (
        <AnswersBox
          className={cn('mt-3 lg:mt-0', QUESTION_STYLES.none.card)}
          canGoBack={canGoBack}
          onBack={onBack}
          onClear={onClear}
        />
      )}
      {nothingFits && (
        <NothingFitsCard className="mt-3 lg:mt-0" onSubmit={onSubmitOther} />
      )}
    </>
  );
}

const isClosedRow = (shape: QuestionShape) =>
  shape === 'strip' || shape === 'bar';

function QuestionTitle({
  question,
  asked,
  shape,
  pinned,
  expandable,
  wide,
  needLabels,
  headingId,
  headingRef,
  onBack,
  onToggle,
}: {
  question: Question;
  asked: V2Question;
  shape: QuestionShape;
  pinned: boolean;
  expandable: boolean;
  wide: boolean | undefined;
  needLabels: Map<string, string>;
  headingId: string;
  headingRef: Ref<HTMLHeadingElement>;
  onBack?: () => void;
  onToggle: () => void;
}) {
  const { t, i18n } = useTranslation('common');
  const closed = isClosedRow(shape);
  const line = shape === 'bar';
  const keyed = { id: question.id, kind: asked.kind, about: asked.about };
  const short = closed
    ? shortTitleOf(
        keyed,
        canonicalType(asked.type) === 'urgency',
        i18n.language,
      )
    : undefined;
  const title = short
    ? t(short.key, short.fallback, { area: short.area })
    : withShortAreaName(
        { ...question, ...keyed },
        (code) => needLabels.get(code),
        i18n.language,
      );

  return (
    <div
      data-sticky-top
      className={cn(
        'flex items-start gap-1',
        !closed && 'relative',
        shape === 'strip' && 'mr-auto max-md:w-full',
        line && 'shrink-[9999] items-center',
      )}
    >
      {onBack && (
        <BackButton
          className={cn('z-10 md:-ml-2', !line && 'mt-[11px]')}
          disabled={false}
          onClick={onBack}
        />
      )}
      <h2
        ref={headingRef}
        id={headingId}
        tabIndex={-1}
        className="min-w-0 flex-1 outline-none"
      >
        <Button
          variant="ghost"
          type="button"
          disabled={wide && !expandable}
          aria-expanded={
            expandable ? !closed : wide ? undefined : shape !== 'folded'
          }
          className={cn(
            'static h-auto min-h-11 w-full justify-between gap-2 px-0 text-left whitespace-normal hover:bg-transparent disabled:opacity-100',
            line && 'min-h-0 py-0',
            expandable && 'after:absolute after:inset-0 active:translate-none!',
          )}
          data-testid="refine-toggle"
          onClick={onToggle}
        >
          <span
            className={cn(
              'flex min-w-0 flex-col items-start',
              line && 'min-w-[6.5rem]',
            )}
          >
            <span
              className={cn(
                'font-semibold',
                pinned
                  ? 'text-lg max-md:text-base'
                  : 'text-[1.375rem] leading-snug',
                line && 'leading-tight max-md:leading-[1.125rem]',
              )}
            >
              {title}
            </span>
            {expandable && (
              <span
                aria-hidden="true"
                className={cn(
                  'text-muted-foreground text-[0.6875rem] font-normal',
                  line && 'leading-[0.875rem] whitespace-nowrap',
                )}
                data-testid="refine-expand"
              >
                {closed
                  ? t('v2_click_to_expand', 'Click to expand')
                  : t('v2_collapse', 'Click to collapse')}
              </span>
            )}
          </span>
        </Button>
      </h2>
      {!closed && (
        <span className="relative z-10">
          <AnswersInfo key={question.id} answers={question.answers} />
        </span>
      )}
    </div>
  );
}

function AnswerButton({
  option,
  on,
  multi,
  shape,
  disabled,
  className,
  onClick,
}: {
  option: Answer;
  on: boolean;
  multi?: boolean;
  shape: QuestionShape;
  disabled: boolean;
  className: string;
  onClick: () => void;
}) {
  const { i18n } = useTranslation('common');
  const line = shape === 'bar';
  return (
    <OptionCard className={cn(className, line && 'max-w-full')}>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={multi || on ? on : undefined}
        className={cn(
          'group flex min-h-11 w-full cursor-pointer rounded-lg bg-transparent px-2 py-2.5 text-left text-base font-medium',
          multi || on
            ? 'items-start gap-2'
            : 'flex-col items-start justify-center',
          line && 'h-8 min-h-8 items-center py-0',
        )}
        onClick={onClick}
      >
        {(on || (multi && !isClosedRow(shape))) && <PickMark on={on} />}
        <span className="flex max-w-full min-w-0 flex-1 flex-col justify-center">
          {line ? (
            <span className="truncate" data-answer-name>
              {shortOptionName(option, i18n.language)}
            </span>
          ) : (
            answerName(option, i18n.language)
          )}
        </span>
      </button>
    </OptionCard>
  );
}

function AnswerRow({
  shape,
  labelledBy,
  noted,
  onShowClipped,
  children,
}: {
  shape: QuestionShape;
  labelledBy: string;
  noted: string;
  onShowClipped: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation('common');
  const [groupRef, clippedCount] = useClippedInert();
  const closed = isClosedRow(shape);
  const line = shape === 'bar';
  return (
    <>
      <div className={cn(closed && 'flex items-center gap-2')}>
        <div
          ref={groupRef}
          role="group"
          aria-labelledby={labelledBy}
          data-line={line || undefined}
          className={cn(
            'flex flex-col gap-2',
            closed &&
              'relative h-[2.875rem] min-w-min flex-1 flex-row flex-wrap items-center overflow-hidden [&_button]:whitespace-nowrap',
            line && 'h-[2.125rem] min-w-0',
            line && 'max-md:[&_button]:text-sm',
            !closed &&
              'grid grid-cols-2 [&>:not([data-testid=option-card])]:col-span-2',
            closed && '[&>*]:relative [&>*]:z-10',
          )}
        >
          {children}
        </div>
        {closed && clippedCount > 0 && (
          <button
            type="button"
            className={cn(
              'relative z-10 shrink-0 cursor-pointer rounded-lg border border-gray-300 bg-gray-100 px-2.5 text-sm font-semibold hover:bg-gray-200',
              line ? 'h-[2.125rem]' : 'h-[2.875rem]',
            )}
            aria-label={t('v2_more_answers', '+{{count}} more answers', {
              count: clippedCount,
            })}
            data-testid="refine-more-count"
            onClick={onShowClipped}
          >
            +{clippedCount}
          </button>
        )}
      </div>
      <p className="text-sm empty:hidden" role="status">
        {noted}
      </p>
    </>
  );
}

function QuestionCard({
  pin,
  cssSlot,
  slot,
  question,
  asked,
  shape,
  closedAtStart,
  beside,
  wide,
  needLabels,
  headingRef,
  answers,
  picks,
  hiddenCount,
  foldsOther,
  canSayNone,
  noted,
  isPending,
  onBack,
  onTitleClick,
  onShowAll,
  onShowClipped,
  onToggleAnswer,
  onAnswer,
  onSubmitOther,
}: {
  pin: QuestionPin;
  cssSlot: string | false;
  slot: QuestionSlot;
  question: Question;
  asked: V2Question;
  shape: QuestionShape;
  closedAtStart: boolean;
  beside: boolean;
  wide: boolean | undefined;
  needLabels: Map<string, string>;
  headingRef: Ref<HTMLHeadingElement>;
  answers: Answer[];
  picks: string[];
  hiddenCount: number;
  foldsOther: boolean;
  canSayNone: boolean;
  noted: string;
  isPending: boolean;
  onBack?: () => void;
  onTitleClick: () => void;
  onShowAll: () => void;
  onShowClipped: () => void;
  onToggleAnswer: (label: string) => void;
  onAnswer: (labels: string[], how?: AnswerHow) => void;
  onSubmitOther: (text: string) => void;
}) {
  const { t } = useTranslation('common');
  const type = styleOf(asked);
  const style = QUESTION_STYLES[type];
  const strip = shape === 'strip';
  const line = shape === 'bar';
  const folded = shape === 'folded';
  const closed = isClosedRow(shape);
  const answersHidden = folded || (closedAtStart && strip);
  const titleId = `refine-question-${slot}`;
  const expandable = beside || pin.pinned;

  return (
    <PinHolder
      pin={pin}
      className={cn('mt-3 flex flex-col gap-3 lg:mt-0', cssSlot)}
      pinnedClassName={PINNED}
    >
      <section
        aria-label="Refine your search"
        aria-busy={isPending}
        className={cn(
          CARD_SURFACE,
          'flex flex-col gap-2 px-2 py-3 md:gap-3 md:p-4',
          beside && 'py-2 md:gap-2 md:py-3',
          strip && 'flex-row flex-wrap items-center md:py-2',
          folded && 'py-0 lg:pb-0',
          style.card,
          pin.pinned && 'rounded-none border-0 py-1.5 shadow-none md:py-2',
          line && 'flex-row items-center md:gap-2',
          line && 'py-1 md:py-[7px]',
          closed && 'relative',
        )}
        data-type={type}
        data-question={question.id}
        data-testid={
          cssSlot ? 'refine-question-title' : 'search-refine-question'
        }
      >
        <QuestionTitle
          question={question}
          asked={asked}
          shape={shape}
          pinned={pin.pinned}
          expandable={expandable}
          wide={wide}
          needLabels={needLabels}
          headingId={titleId}
          headingRef={headingRef}
          onBack={onBack}
          onToggle={onTitleClick}
        />
        <div
          className={cn(
            'flex flex-col gap-2 md:gap-3',
            answersHidden && 'hidden',
            closed && 'flex-1',
            closed && (line ? 'min-w-0' : 'min-w-min'),
            strip && 'max-md:basis-full',
          )}
        >
          <AnswerRow
            shape={shape}
            labelledBy={titleId}
            noted={noted}
            onShowClipped={onShowClipped}
          >
            {answers.map((option) => (
              <AnswerButton
                key={option.label}
                option={option}
                on={picks.includes(option.label)}
                multi={question.multi}
                shape={shape}
                disabled={isPending}
                className={style.button}
                onClick={() =>
                  question.multi
                    ? onToggleAnswer(option.label)
                    : onAnswer([option.label])
                }
              />
            ))}
            {!closed && (hiddenCount > 0 || foldsOther) && (
              <Button
                variant="link"
                type="button"
                className="h-auto min-h-11 shrink-0 justify-self-start px-1 text-sm font-semibold underline"
                data-testid="show-more-options"
                onClick={onShowAll}
              >
                {hiddenCount > 0
                  ? t('v2_show_more_count', {
                      count: hiddenCount,
                      defaultValue: `Show more (${hiddenCount})`,
                    })
                  : t('v2_show_more', 'Show more')}
              </Button>
            )}
            {asked.allow_other && !foldsOther && !closed && (
              <OtherBox
                placeholder={t('v2_other_own', 'Other: type your own')}
                onSubmit={onSubmitOther}
              />
            )}
            <p className="sr-only" role="status">
              {picks.length > 0 ? `${picks.length} picked.` : ''}
            </p>
            {!closed && picks.length === 0 && canSayNone && (
              <div className="flex w-full">
                <Button
                  variant="outline"
                  type="button"
                  disabled={isPending}
                  className="border-control-border h-auto min-h-11 rounded-lg bg-white px-4 text-sm font-semibold"
                  data-testid="refine-none"
                  onClick={() => onAnswer([], 'none')}
                >
                  {t('v2_none_of_these', 'None of these')}
                </Button>
              </div>
            )}
          </AnswerRow>
        </div>
        {picks.length > 0 && !answersHidden && (
          <div
            className={cn(
              'sticky bottom-[calc(max(1rem,env(safe-area-inset-bottom))+4.5rem+var(--jump-to-top-room,0px))] z-20 flex items-center gap-2 -mx-2 -mb-3 rounded-b-lg border-t px-3 py-2 md:-mx-4 lg:bottom-[var(--jump-to-top-room,0px)] md:-mb-4 md:px-4',
              QUESTION_TINT,
              pin.pinned && 'bottom-0 lg:bottom-0',
              closed &&
                'static m-0 shrink-0 border-0 bg-transparent p-0 md:static md:m-0 md:p-0',
            )}
            data-testid="refine-footer"
          >
            <Button
              type="button"
              disabled={isPending}
              className={cn(
                'relative z-10 h-auto min-h-11 flex-1 rounded-lg px-5 text-sm font-semibold',
                line && 'max-md:px-3',
              )}
              data-testid="refine-continue"
              onClick={() => onAnswer(picks)}
            >
              {sameLabels(picks, preselectedLabels(question))
                ? t('v2_looks_good', 'Looks good')
                : 'Continue'}
            </Button>
          </div>
        )}
      </section>
    </PinHolder>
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
  const v2 =
    view === 'medium'
      ? undefined
      : refineQuestionOf(
          data,
          skipped && skipped.query === label ? skipped.id : undefined,
        );
  const isPending = isFetching || isWriting;
  const viewMode = useViewMode();
  const closedAtStart =
    v2 !== undefined && startsClosed(v2, view !== 'none', viewMode);
  const blocking =
    v2 !== undefined && !closedAtStart && goesAboveResults(v2, view !== 'none');
  const beside = v2 !== undefined && !blocking;
  const pin = useQuestionPin(collapsed, setCollapsed);
  const [openStripId, setOpenStripId] = useState<string>();
  const measured = wide !== undefined;
  const homeSlot = questionSlotOf(wide, view === 'high');
  const mine = homeSlot === undefined || homeSlot === slot;
  const cssSlot =
    homeSlot === undefined &&
    (slot === 'above' ? 'max-md:hidden' : 'md:hidden');
  const mineRef = useRef(mine);
  mineRef.current = mine;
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
      !mine ||
      !measured ||
      !v2 ||
      view !== 'none' ||
      isPlaceholderData ||
      shownIds.current.has(v2.id)
    )
      return;
    shownIds.current.add(v2.id);
    trackQuestionShown(v2);
  }, [mine, measured, v2?.id, view, isPlaceholderData]);
  const { picks, toggle, clear } = useAnswerPicks(
    question.id,
    preselectedLabels(question),
    refinePicksAtom,
  );
  const [shownAllId, setShownAllId] = useAtom(refineShowAllAtom);
  const showAll = shownAllId === question.id;
  const foldsOther = Boolean(v2?.allow_other) && !showAll;
  const { shown: shownAnswers, hidden: hiddenCount } = visibleOptions(
    { kind: v2?.kind },
    question.answers.map((a) => ({ ...a, value: a.value ?? a.label })),
    showAll,
    BLOCKING_OPTION_LIMIT,
  );
  const allAnswers = visibleOptions(
    { kind: v2?.kind },
    question.answers.map((a) => ({ ...a, value: a.value ?? a.label })),
    true,
  ).shown;
  const rowOrderKey = `${question.id}|${pin.pinned}|${collapsed}|${openStripId === question.id}`;
  const rowOrderPicks = useRef({ key: rowOrderKey, labels: picks });
  if (rowOrderPicks.current.key !== rowOrderKey)
    rowOrderPicks.current = { key: rowOrderKey, labels: picks };
  const [noted, setNoted] = useState('');
  useEffect(() => {
    if (mine && !pin.pinned) setCollapsed(false);
  }, [question.id, mine]);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const lastQuestionId = useRef(question.id);
  useEffect(() => {
    if (lastQuestionId.current === question.id) return;
    lastQuestionId.current = question.id;
    if (mineRef.current) scrollToQuestionTop(pin.holderRef.current);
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
  const improving = useWaitSkeleton(
    Boolean(data) &&
      !newSearchPending &&
      (isWriting || (isFetching && isPlaceholderData)),
  );
  const keptHolderHeight = useRef<number | undefined>(undefined);
  useEffect(() => {
    const element = pin.holderRef.current;
    if (!element || improving) return;
    const observer = new ResizeObserver(() => {
      if (element.offsetHeight > 0)
        keptHolderHeight.current = element.offsetHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [question.id, improving, mine]);

  if (!label || refine) return null;
  if (improving && mine)
    return <QuestionSkeleton improving height={keptHolderHeight.current} />;
  if (!mine) return null;
  if (
    newSearchPending ||
    (isFetching &&
      (!data || (isPlaceholderData && freshLabel.current !== label)))
  )
    return <QuestionSkeleton />;
  if (!data) return null;
  const submitOther = (text: string) => {
    setNoted('Thank you. We added that to your search.');
    clear();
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
    clear();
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
    write(NO_DANGER, undefined, true, [{ value: '', label: noDangerLabel }]);
  };
  const yesNow = () => {
    if (!emergencyQ) return;
    moveFocus.current = true;
    writeAnswer(emergencyQ, ['U-0']);
  };

  const goBack = () => {
    moveFocus.current = true;
    back();
  };
  const clearAll = () => {
    moveFocus.current = true;
    clearAnswers();
  };

  if (view === 'medium')
    return (
      <DangerQuestion
        pin={pin}
        className={cssSlot}
        emergencyQ={emergencyQ}
        onYes={yesNow}
        onNo={skipEmergency}
      />
    );
  if (!v2)
    return (
      <AnsweredCard
        answered={answered}
        canGoBack={canGoBack}
        nothingFits={nothingFits}
        onBack={goBack}
        onClear={clearAll}
        onSubmitOther={submitOther}
      />
    );

  const shape = questionShapeOf({
    pinned: pin.pinned,
    collapsed,
    beside,
    opened: openStripId === question.id,
    wide,
  });
  const expandable = beside || pin.pinned;
  const toggleExpanded = () => {
    if (pin.pinned) pin.toggle();
    else setOpenStripId(shape === 'strip' ? question.id : undefined);
  };
  const showEveryAnswer = () => setShownAllId(question.id);

  return (
    <QuestionCard
      pin={pin}
      cssSlot={cssSlot}
      slot={slot}
      question={question}
      asked={v2}
      shape={shape}
      closedAtStart={closedAtStart}
      beside={beside}
      wide={wide}
      needLabels={needLabels}
      headingRef={questionRef}
      answers={
        isClosedRow(shape)
          ? orderPicksFirst(allAnswers, rowOrderPicks.current.labels)
          : shownAnswers
      }
      picks={picks}
      hiddenCount={hiddenCount}
      foldsOther={foldsOther}
      canSayNone={canSayNone}
      noted={noted}
      isPending={isPending}
      onBack={canGoBack ? goBack : undefined}
      onTitleClick={expandable ? toggleExpanded : pin.toggle}
      onShowAll={showEveryAnswer}
      onShowClipped={() => {
        showEveryAnswer();
        toggleExpanded();
      }}
      onToggleAnswer={toggle}
      onAnswer={answer}
      onSubmitOther={submitOther}
    />
  );
}
