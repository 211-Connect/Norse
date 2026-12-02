'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { ArrowLeft, Loader2, X } from 'lucide-react';
import {
  FormEvent,
  CSSProperties,
  ReactNode,
  useEffect,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useTranslation } from 'react-i18next';

import {
  trackQuestionAnswered,
  trackQuestionShown,
} from '@/app/(app)/features/search/v2/v2-analytics';
import { EmergencyBox } from '@/app/(app)/features/search/components/emergency-box';
import { isV2QueryTooLong } from '@/app/(app)/features/search/v2/query-length';
import { guideHotlines } from '@/app/(app)/features/search/components/emergency-line';
import {
  EmergencyPopup,
  emergencyPopupDismissedAtom,
  flaggedAtom,
  OptionCard,
  OptionCount,
  OtherBox,
  PICKED,
  PickMark,
  QUESTION_STYLES,
  resultCount,
  toCardQuestion,
  useAnswerPicks,
  valueOfLabel,
} from '@/app/(app)/features/search/components/search-follow-up';
import { useNavigateAiSearch } from '@/app/(app)/features/search/hooks';
import {
  emergencyQuestionOf,
  isSoftEmergency,
  canonicalType,
  guideQuestionOf,
  isDangerDismissed,
  totalOf,
  useV2Navigate,
  useV2Search,
  useV2Url,
} from '@/app/(app)/features/search/v2/use-v2-search';
import { Button } from '@/app/(app)/shared/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogPortal,
  DialogTitle,
} from '@/app/(app)/shared/components/ui/dialog';
import { buildSearchLocationPayload } from '@/app/(app)/shared/lib/search-location-meta';
import { searchGuideOpenAtom } from '@/app/(app)/shared/store/dialogs';
import { useLockPageScroll } from '@/app/(app)/shared/hooks/use-lock-page-scroll';
import {
  canGoBackFrom,
  hasSavedLocation,
  keepsGuideOpen,
  asksLocationStep,
  blocksResultsWithoutLocation,
  MIN_PLACE_LOADING_MS,
  placeWriteStillValid,
  showBottomBar,
} from '@/app/(app)/features/search/v2/guide-rules';
import {
  CLEAR_LOCATION_CHANGES,
  isPickedPlace,
} from '@/app/(app)/features/search/v2/landing';
import { isEverywhereLocation } from '@/app/(app)/shared/lib/search-utils';
import {
  emergencyPopupMode,
  isUrgencyAnswered,
  otherChanges,
  type V2Changes,
  visibleOptions,
  withEmergencyAnswers,
} from '@/app/(app)/features/search/v2/v2-contract';

import { useAppConfig } from '../../hooks/use-app-config';
import { useFlag } from '../../hooks/use-flag';
import {
  LOCATION_INPUT_ID,
  SEARCH_DIALOG_ID,
  SEARCH_INPUT_ID,
} from '../../lib/constants';
import { cn } from '../../lib/utils';
import {
  searchCoordinatesAtom,
  searchLocationAtom,
  searchRegionAtom,
  userCoordinatesAtom,
} from '../../store/search';
import { LocationSearchBar } from './location-search-bar';
import { SearchNeedInput } from './search-need-form';

const LOCATION_STEP = 'location';

const CARD_SCROLL_CLASS = 'overflow-y-auto overscroll-contain scroll-pb-24';
const CARD_INNER_SCROLL_CLASS = 'overflow-hidden';

export function GuideShell({
  children,
  dataStep,
  focusId,
  onClose,
  onEscape,
  innerScroll = false,
}: {
  children: ReactNode;
  dataStep: string;
  focusId?: string;
  onClose: () => void;
  onEscape?: () => boolean;
  innerScroll?: boolean;
}) {
  const [top, setTop] = useState(0);
  useLockPageScroll();
  const setGuideOpen = useSetAtom(searchGuideOpenAtom);
  useEffect(() => {
    setGuideOpen(true);
    return () => setGuideOpen(false);
  }, [setGuideOpen]);
  useEffect(() => {
    const header = document.querySelector('header');
    setTop(Math.max(0, header?.getBoundingClientRect().bottom ?? 0));
  }, []);

  return (
    <Dialog modal={false} open onOpenChange={(open) => !open && onClose()}>
      <DialogPortal>
        <div
          aria-hidden="true"
          className="fixed inset-x-0 bottom-0 z-40 bg-black/40 max-sm:hidden"
          style={{ top }}
        />
      </DialogPortal>
      <DialogContent
        bare
        overlay={false}
        withClose={false}
        aria-modal="false"
        id={SEARCH_DIALOG_ID}
        data-testid={SEARCH_DIALOG_ID}
        data-step={dataStep}
        className={cn(
          'fixed top-[calc(var(--guide-top)+12px)] left-1/2 z-50 flex max-h-[calc(100dvh-var(--guide-top)-24px-var(--exit-room,0px))] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 flex-col gap-4 rounded-2xl bg-white p-5 shadow-2xl max-xl:[--exit-room:3.5rem] max-sm:[--exit-room:0px] max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none max-sm:pt-[4.25rem] max-sm:pb-[calc(1.25rem+var(--exit-room))] max-sm:shadow-none',
          innerScroll ? CARD_INNER_SCROLL_CLASS : CARD_SCROLL_CLASS,
        )}
        style={
          {
            '--guide-top': `${top}px`,
          } as CSSProperties
        }
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (focusId) document.getElementById(focusId)?.focus();
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if (keepsGuideOpen(event.target)) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (onEscape?.()) event.preventDefault();
        }}
      >
        <DialogTitle className="sr-only">Find help</DialogTitle>
        <DialogDescription className="sr-only">
          One question at a time. You can see your results at any step.
        </DialogDescription>
        <div
          aria-hidden="true"
          data-testid="guide-top-bar"
          className="fixed inset-x-0 top-0 z-[55] h-[3.25rem] border-b border-gray-200 bg-white sm:hidden"
        />
        <DialogClose
          data-testid="guide-close"
          className="absolute top-4 right-4 flex size-9 cursor-pointer items-center justify-center rounded-lg after:absolute after:-inset-1 after:content-[''] max-sm:fixed max-sm:top-2 max-sm:right-auto max-sm:left-2 max-sm:z-[56] max-sm:h-11 max-sm:w-auto max-sm:min-w-11 max-sm:gap-1 max-sm:px-3 max-sm:text-sm max-sm:font-semibold"
        >
          <X className="size-5 max-sm:hidden" aria-hidden="true" />
          <ArrowLeft className="size-5 sm:hidden" aria-hidden="true" />
          <span className="sr-only max-sm:hidden">Close</span>
          <span className="sm:hidden">Back</span>
        </DialogClose>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function PageShell({
  children,
  dataStep,
}: {
  children: ReactNode;
  dataStep: string;
  onClose?: () => void;
}) {
  return (
    <section
      aria-label="Questions about your search"
      data-testid="landing-guide"
      data-step={dataStep}
      className="flex min-h-0 flex-1 flex-col gap-4"
    >
      {children}
    </section>
  );
}

function GuideRegion({
  onPage,
  children,
}: {
  onPage: boolean;
  children: ReactNode;
}) {
  if (!onPage) return <>{children}</>;
  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain"
      data-testid="guide-scroll"
    >
      {children}
    </div>
  );
}

export function GuideSkeleton() {
  const bar = 'rounded-lg bg-gray-200 motion-safe:animate-pulse';
  return (
    <div
      aria-hidden="true"
      className="flex flex-col gap-3"
      data-testid="guide-skeleton"
    >
      <div className={cn(bar, 'h-8 w-3/4')} />
      <div className="flex flex-col gap-2">
        <div className={cn(bar, 'h-12 w-full')} />
        <div className={cn(bar, 'h-12 w-full')} />
        <div className={cn(bar, 'h-12 w-full')} />
      </div>
    </div>
  );
}

export function SearchGuide({
  focusByDefault = 'search',
  restoreFocusElement,
  setOpen,
}: {
  focusByDefault?: 'search' | 'location';
  restoreFocusElement?: HTMLElement | null;
  setOpen: (open: boolean) => void;
}) {
  const appConfig = useAppConfig();
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const userCoordinates = useAtomValue(userCoordinatesAtom);
  const [isPending, startTransition] = useTransition();
  const navigate = useNavigateAiSearch({
    setDialogOpen: setOpen,
    startTransition,
  });
  const [needError, setNeedError] = useState(false);

  useEffect(
    () => () => restoreFocusElement?.focus({ preventScroll: true }),

    [],
  );

  const submitNeed = async (event: FormEvent) => {
    event.preventDefault();
    const sent = navigate({
      landing: true,
      locationPayload: buildSearchLocationPayload(
        searchCoordinates,
        userCoordinates,
        appConfig.tenantId,
      ),
    });
    setNeedError(!sent);
  };

  return (
    <GuideShell
      dataStep="need"
      focusId={
        focusByDefault === 'location' ? LOCATION_INPUT_ID : SEARCH_INPUT_ID
      }
      onClose={() => setOpen(false)}
    >
      <form
        onSubmit={submitNeed}
        className="flex flex-col gap-2 pt-8"
        aria-busy={isPending}
      >
        <SearchNeedInput
          inputId={SEARCH_INPUT_ID}
          onChange={() => setNeedError(false)}
        />
        {needError && (
          <p role="alert" className="text-red-700 font-semibold">
            Tell us what you need help with first.
          </p>
        )}
      </form>
    </GuideShell>
  );
}

export function SearchGuideFromUrl({
  placement = 'dialog',
}: {
  placement?: 'dialog' | 'page';
} = {}) {
  const onPage = placement === 'page';
  const { t } = useTranslation('common');
  const skipToResults = t('v2_skip_to_results', 'Skip to results');
  const tenantHotlines = useAppConfig()?.search?.hotlines;
  const { data, isFetching, isPlaceholderData, error, query, refetch } =
    useV2Search();
  const { params, asked, needs, passedNeeds, foreignUrgency } = useV2Url();
  const {
    answer: answerWrite,
    answerToResults: answerToResultsWrite,
    toResults,
    write,
    isPending: isWriting,
  } = useV2Navigate();
  const writeAnswer: typeof answerWrite = (q, picked, extra) => {
    trackQuestionAnswered(q, picked);
    answerWrite(q, picked, extra);
  };
  const answerToResults: typeof answerToResultsWrite = (q, picked) => {
    trackQuestionAnswered(q, picked);
    answerToResultsWrite(q, picked);
  };
  const dismissedFor = useAtomValue(emergencyPopupDismissedAtom);
  const setDismissed = useSetAtom(emergencyPopupDismissedAtom);
  const askedAtStart = useRef(asked.length);
  const searchLocation = useAtomValue(searchLocationAtom);
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const setFlagged = useSetAtom(flaggedAtom);
  const requireLocation = useFlag('requireUserLocation');
  const [locationError, setLocationError] = useState(false);
  const [placeSaving, setPlaceSaving] = useState(false);
  const [typingPlace, setTypingPlace] = useState(false);
  useEffect(() => {
    const sync = () => {
      const active = document.activeElement;
      setTypingPlace(
        active?.getAttribute('role') === 'combobox' &&
          Boolean(active.closest(`#${SEARCH_DIALOG_ID}`)),
      );
    };
    document.addEventListener('focusin', sync);
    document.addEventListener('focusout', sync);
    return () => {
      document.removeEventListener('focusin', sync);
      document.removeEventListener('focusout', sync);
    };
  }, []);
  const placeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(placeTimer.current), []);
  const paramsKey = params.toString();
  const currentParams = useRef(paramsKey);
  currentParams.current = paramsKey;
  useEffect(() => {
    clearTimeout(placeTimer.current);
    setPlaceSaving(false);
  }, [paramsKey]);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const emergencyQ = emergencyQuestionOf(data);
  const dismissed = isDangerDismissed(
    dismissedFor,
    query,
    params.get('urgency'),
  );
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
  const guideNext = guideQuestionOf(data, asked, askedForNext);
  const v2 =
    guideNext &&
    canonicalType(guideNext.type) === 'emergency' &&
    isSoftEmergency(guideNext)
      ? withEmergencyAnswers(guideNext)
      : guideNext;
  const hasLocation = hasSavedLocation({
    urlLocation: params.get('location'),
    urlCoords: params.get('coords'),
    searchLocation,
    searchCoordinates,
    searchRegion,
  });
  const locationDone = hasLocation || asked.includes(LOCATION_STEP);
  const used = new Set(asked).size;
  const hasQuestions = (data?.clarification.questions.length ?? 0) > 0;
  const showLocation =
    placeSaving ||
    asksLocationStep({
      locationDone,
      isEmergency: v2 ? canonicalType(v2.type) === 'emergency' : false,
      used,
      onPage,
      hasQuestions,
      requireLocation,
    });
  const question =
    v2 && (canonicalType(v2.type) === 'emergency' || !showLocation)
      ? v2
      : undefined;
  const card = question ? toCardQuestion(question) : undefined;
  const style = card ? QUESTION_STYLES[card.type ?? 'subtle'] : undefined;
  const isEmergency = question
    ? canonicalType(question.type) === 'emergency'
    : false;
  const hotline =
    Boolean(emergencyQ) &&
    !popupMode &&
    !isUrgencyAnswered(params.get('urgency'));
  const hotlines = guideHotlines(tenantHotlines, emergencyQ);
  const soft = isSoftEmergency(emergencyQ);
  const isPending = isFetching || isWriting;
  const busy = isPending || placeSaving;
  const { picks, toggle, clear } = useAnswerPicks(question?.id);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [question?.id]);
  const { shown: shownAnswers, hidden: hiddenCount } = visibleOptions(
    { placement: question?.placement },
    (card?.answers ?? []).map((a) => ({ ...a, value: a.value ?? a.label })),
    showAll,
  );
  const canDeferLocation = showLocation && !requireLocation;
  const canSkip = !showLocation || !requireLocation;
  const canSkipQuestion =
    onPage && Boolean(question) && !isEmergency && picks.length === 0;
  const showBar = canSkip || canDeferLocation || onPage || picks.length > 0;
  const finished = Boolean(data) && !isPending && !showLocation && !question;
  const waiting = (!data && !error) || finished;

  useEffect(() => {
    if (!finished) return;
    if (onPage) toResults({}, 'replace');
    else write({ refine: null }, 'replace');
  }, [finished]);

  const shownIds = useRef(new Set<string>());
  useEffect(() => {
    if (!question || popupMode || shownIds.current.has(question.id)) return;
    shownIds.current.add(question.id);
    trackQuestionShown(question);
  }, [question?.id, popupMode]);

  const stepKey = showLocation ? LOCATION_STEP : (question?.id ?? 'none');
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [stepKey]);

  const lastLocation = useRef(searchLocation);
  const wasShowingLocation = useRef(showLocation);
  useEffect(() => {
    if (lastLocation.current === searchLocation) return;
    lastLocation.current = searchLocation;
    if (!wasShowingLocation.current || !searchLocation) return;
    const everywhere = isEverywhereLocation(searchLocation);
    if (!everywhere && !isPickedPlace(searchCoordinates, searchRegion)) return;
    setLocationError(false);
    const coords = Array.isArray(searchCoordinates)
      ? searchCoordinates.join(',')
      : String(searchCoordinates ?? '');
    const changes: V2Changes = everywhere
      ? { ...CLEAR_LOCATION_CHANGES, asked: [...asked, LOCATION_STEP] }
      : {
          location: searchLocation,
          coords: coords || null,
          region: searchRegion || null,
          asked: [...asked, LOCATION_STEP],
        };
    setPlaceSaving(true);
    clearTimeout(placeTimer.current);
    const scheduledParams = currentParams.current;
    placeTimer.current = setTimeout(() => {
      if (
        placeWriteStillValid({
          scheduledParams,
          currentParams: currentParams.current,
        })
      ) {
        write(changes);
      }
      setPlaceSaving(false);
    }, MIN_PLACE_LOADING_MS);
    return () => {
      clearTimeout(placeTimer.current);
      setPlaceSaving(false);
    };
  }, [searchLocation]);
  useEffect(() => {
    wasShowingLocation.current = showLocation;
  });

  if (!query || finished) return null;

  const closeGuide = () => write({ refine: null });
  const emergencyId = emergencyQ?.id ?? 'emergency';
  const lastBackIdx = asked.findLastIndex(
    (id, i) => id !== emergencyId && i >= askedAtStart.current,
  );
  const canGoBack = canGoBackFrom({
    onPage,
    asked: askedForNext,
    lastBackIdx,
    locationStep: LOCATION_STEP,
    emergencyId,
  });
  const goBack = () => window.history.go(-(asked.length - lastBackIdx));
  const skipQuestion = () => answerQuestion([]);
  const notNow = () => write({ asked: [...asked, LOCATION_STEP] });
  const answerQuestion = (labels: string[]) => {
    if (!question) return;
    clear();
    writeAnswer(
      question,
      labels.map((l) => valueOfLabel(question, l)),
    );
  };
  const skipEmergency = () => {
    if (emergencyQ) trackQuestionAnswered(emergencyQ, []);
    if (emergencyQ) write({ asked: [...new Set([...asked, emergencyQ.id])] });
  };
  const seeResults = () => {
    if (blocksResultsWithoutLocation({ requireLocation, hasLocation })) {
      return setLocationError(true);
    }
    if (onPage) {
      if (question && picks.length) {
        return answerToResults(
          question,
          picks.map((l) => valueOfLabel(question, l)),
        );
      }
      return toResults();
    }
    if (question && picks.length) {
      return writeAnswer(
        question,
        picks.map((l) => valueOfLabel(question, l)),
        { refine: null },
      );
    }
    closeGuide();
  };
  const backToSearch = () => {
    write({
      refine: null,
      needs: null,
      passed_needs: null,
      urgency: null,
      asked: null,
    });
    setTimeout(() => document.getElementById(SEARCH_INPUT_ID)?.focus(), 0);
  };
  const submitOther = (text: string) => {
    if (!question) return;
    setFlagged((prev) => [...prev, text]);
    writeAnswer(
      question,
      picks.map((l) => valueOfLabel(question, l)),
      otherChanges(question, params.get('query'), text, { needs, passedNeeds }),
    );
  };

  const Shell = onPage ? PageShell : GuideShell;
  return (
    <Shell
      dataStep={showLocation ? 'location' : question ? 'question' : 'loading'}
      onClose={closeGuide}
    >
      <GuideRegion onPage={onPage}>
        <div
          className={cn('flex flex-col items-start gap-1', !onPage && 'pr-10')}
        >
          {!onPage && (
            <>
              <Button
                variant="link"
                type="button"
                className="-ml-1 h-auto min-h-11 gap-1 px-1 text-sm font-semibold no-underline"
                data-testid="guide-back-to-search"
                onClick={backToSearch}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Back to search
              </Button>
              <p className="text-muted-foreground text-sm">
                Your search:{' '}
                <span className="text-foreground font-medium">
                  &ldquo;{query}&rdquo;
                </span>
              </p>
            </>
          )}
        </div>

        {error && (
          <div className="flex flex-col items-start gap-2">
            <p role="alert" className="font-semibold text-red-700">
              {t('v2_guide_error', 'We could not load the next question.')}
            </p>
            {!isV2QueryTooLong(params) && (
              <Button
                type="button"
                className="h-auto min-h-11 rounded-lg px-5 text-base font-semibold"
                data-testid="guide-retry"
                disabled={isFetching}
                onClick={() => void refetch()}
              >
                {t('v2_guide_retry', 'Try again')}
              </Button>
            )}
          </div>
        )}
        <p
          role="status"
          className={cn(
            'text-muted-foreground flex items-center gap-2 text-sm',
            !(busy || waiting) || error ? 'sr-only' : '',
          )}
          data-testid="guide-loading"
        >
          {(busy || waiting) && !error && (
            <>
              <Loader2
                className="size-4 motion-safe:animate-spin"
                aria-hidden="true"
              />
              Looking at your search…
            </>
          )}
        </p>

        {hotline && !isEmergency && (
          <EmergencyBox hotlines={hotlines} soft={soft} />
        )}

        {emergencyQ && popupMode && (
          <EmergencyPopup
            key={query}
            mode={popupMode}
            question={withEmergencyAnswers(emergencyQ)}
            hotlines={hotlines}
            busy={isPending}
            onAnswer={(value) => {
              const q = withEmergencyAnswers(emergencyQ);
              writeAnswer(q, [value]);
            }}
            onContinue={() => {
              setDismissed(query);
              if (
                onPage &&
                !blocksResultsWithoutLocation({ requireLocation, hasLocation })
              ) {
                toResults();
              }
            }}
          />
        )}

        {card && isEmergency && question && !popupMode && (
          <>
            <h2 ref={headingRef} tabIndex={-1} className="sr-only">
              {isPlaceholderData ? '' : card.text}
            </h2>
            <EmergencyBox
              question={soft && !isPlaceholderData ? card : undefined}
              hotlines={hotlines}
              soft={soft}
              busy={isPending}
              onAnswer={(option) => answerQuestion([option.label])}
              onSkip={soft && !isPlaceholderData ? skipEmergency : undefined}
            />
          </>
        )}

        {data && (showLocation || (card && !isEmergency)) && (
          <div className="relative" data-testid="guide-step-body">
            {data && busy && (
              <div className="absolute inset-0 z-10 bg-white">
                <GuideSkeleton />
              </div>
            )}
            <div
              className={cn('flex flex-col gap-4', data && busy && 'invisible')}
              inert={data && busy ? true : undefined}
            >
              {showLocation && (
                <div className="flex flex-col gap-3">
                  <h2
                    ref={headingRef}
                    tabIndex={-1}
                    className="text-2xl font-semibold outline-none"
                  >
                    Where should we look?
                  </h2>
                  {requireLocation && (
                    <p>We need your location to show services you can use.</p>
                  )}
                  <LocationSearchBar
                    inputId={LOCATION_INPUT_ID}
                    listClassName="z-30 rounded-md border border-gray-300 shadow-lg"
                    myLocationInline
                    anchorList="input"
                    commitAfterLoad
                    rankEverywhere
                    className="w-full"
                  />
                  {locationError && (
                    <p
                      role="alert"
                      className="border-red-700 text-red-700 rounded-lg border bg-red-50 p-3 font-semibold"
                    >
                      Add your location to continue. We can only show services
                      where you are.
                    </p>
                  )}
                </div>
              )}

              {card && !isEmergency && style && question && (
                <div className="flex flex-col gap-3" aria-busy={isPending}>
                  <div className="flex items-start gap-2">
                    {canGoBack && (
                      <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        aria-label="Previous question"
                        className="text-primary hover:bg-primary/10 -ml-2 size-9 shrink-0 rounded-full"
                        data-testid="guide-back"
                        onClick={goBack}
                      >
                        <ArrowLeft className="size-5" aria-hidden="true" />
                      </Button>
                    )}
                    <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-2">
                      <div className="min-w-0 flex-1">
                        <h2
                          ref={headingRef}
                          id="guide-question"
                          aria-describedby={
                            card.multi ? 'guide-hint' : undefined
                          }
                          tabIndex={-1}
                          className="text-2xl font-semibold outline-none"
                        >
                          {card.text}
                        </h2>
                        {card.multi && (
                          <p id="guide-hint" className="text-muted-foreground">
                            Pick all that fit.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                  <div
                    role="group"
                    aria-labelledby="guide-question"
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
                            aria-pressed={card.multi ? on : undefined}
                            className={cn(
                              'group flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg bg-transparent py-2 pr-12 pl-4 text-left font-medium disabled:opacity-60',
                            )}
                            onClick={() =>
                              card.multi
                                ? toggle(option.label)
                                : answerQuestion([option.label])
                            }
                          >
                            {card.multi && <PickMark on={on} />}
                            <span className="flex flex-1 flex-col">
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
                        className="h-auto min-h-11 self-start px-1 text-base font-semibold underline"
                        data-testid="show-more-options"
                        onClick={() => setShowAll(true)}
                      >
                        Show more ({hiddenCount})
                      </Button>
                    )}
                    {question.allow_other && (
                      <OtherBox
                        key={question.id}
                        placeholder="Other: type your own"
                        onSubmit={submitOther}
                      />
                    )}
                    <p className="sr-only" role="status">
                      {picks.length > 0 ? `${picks.length} picked.` : ''}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {data && (
          <p
            className="sr-only"
            role="status"
            data-testid="guide-results-count"
          >
            {resultCount(totalOf(data))} found so far.
          </p>
        )}
      </GuideRegion>

      {showBottomBar({
        waiting,
        showBar,
        isPending,
        placeSaving,
        typingPlace,
      }) && (
        <div
          className={cn(
            'flex min-h-11 flex-wrap items-center justify-between gap-3',
            onPage
              ? 'shrink-0 -mx-5 border-t bg-white px-5 pt-3 max-sm:flex-nowrap max-sm:gap-2'
              : 'sticky -bottom-5 z-10 -mx-5 -mb-5 border-t bg-white px-5 py-3 max-sm:flex-nowrap max-sm:gap-2 max-sm:-bottom-[calc(1.25rem+var(--exit-room))] max-sm:-mb-[calc(1.25rem+var(--exit-room))] max-sm:pb-[calc(0.75rem+var(--exit-room))]',
          )}
        >
          {canSkipQuestion && (
            <Button
              variant="outline"
              type="button"
              disabled={isPending}
              className="border-control-border h-auto min-h-11 shrink-0 rounded-lg bg-white px-5 text-base font-semibold max-sm:px-4"
              data-testid="guide-skip-question"
              onClick={skipQuestion}
            >
              Skip question
            </Button>
          )}
          {canDeferLocation && (
            <Button
              variant="highlight"
              type="button"
              className="h-auto min-h-11 rounded-lg bg-white px-5 text-base font-semibold"
              data-testid="guide-location-not-now"
              onClick={notNow}
            >
              Not now
            </Button>
          )}
          {picks.length > 0 && question && (
            <Button
              type="button"
              disabled={isPending}
              className="h-auto min-h-11 w-full rounded-lg px-5 text-base font-semibold"
              data-testid="guide-continue"
              onClick={() => answerQuestion(picks)}
            >
              Continue
            </Button>
          )}
          {(canSkip || onPage) && picks.length === 0 && (
            <Button
              type="button"
              disabled={isWriting}
              className="ml-auto h-auto min-h-11 rounded-lg px-5 text-base font-semibold max-sm:px-3"
              data-testid="guide-see-results"
              onClick={seeResults}
            >
              {onPage
                ? t('v2_show_results_now', 'Show results now')
                : data
                  ? `${skipToResults} (${totalOf(data)})`
                  : skipToResults}
            </Button>
          )}
        </div>
      )}
    </Shell>
  );
}

export function SearchGuideWhenRefining() {
  const { refine } = useV2Url();
  return refine ? <SearchGuideFromUrl /> : null;
}
