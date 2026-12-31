'use client';

import { CARD_SURFACE } from '@/app/(app)/shared/components/ui/card';
import { useAtomValue, useSetAtom } from 'jotai';
import { ArrowLeft, Loader2, X } from 'lucide-react';
import {
  useCallback,
  FormEvent,
  CSSProperties,
  ReactNode,
  useEffect,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useTranslation } from 'react-i18next';

import { focusFirstVisible } from '@/app/(app)/shared/lib/focus-control';

import { BackButton } from '@/app/(app)/features/search/components/answer-back';
import {
  preselectedLabels,
  sameLabels,
} from '@/app/(app)/features/search/v2/question-types';
import { useCrisis } from '@/app/(app)/features/search/v2/use-crisis';
import {
  trackQuestionAnswered,
  trackQuestionShown,
} from '@/app/(app)/features/search/v2/v2-analytics';
import { isV2QueryTooLong } from '@/app/(app)/features/search/v2/query-length';
import {
  flaggedAtom,
  AnswersInfo,
  OptionCard,
  NothingFitsCard,
  OtherBox,
  PickMark,
  QUESTION_STYLES,
  QUESTION_TINT,
  resultCount,
  toCardQuestion,
  useAnswerPicks,
  useFollowUpSafety,
  valueOfLabel,
} from '@/app/(app)/features/search/components/search-follow-up';
import { useNavigateAiSearch } from '@/app/(app)/features/search/hooks';
import {
  canonicalType,
  guideQuestionOf,
  totalOf,
  useAnswerBack,
  useAnswerCount,
  useV2Navigate,
  useV2Search,
  useV2Url,
  skippedQuestionAtom,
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
import {
  dropOverlayEntry,
  useCloseOnBack,
} from '@/app/(app)/shared/lib/overlay-history';
import { buildSearchLocationPayload } from '@/app/(app)/shared/lib/search-location-meta';
import {
  QUICK_EXIT_CLASSNAME,
  SafeExitLink,
} from '@/app/(app)/shared/components/safe-exit-link';
import { searchGuideOpenAtom } from '@/app/(app)/shared/store/dialogs';
import { useLockPageScroll } from '@/app/(app)/shared/hooks/use-lock-page-scroll';
import {
  hasSavedLocation,
  keepsGuideOpen,
  asksLocationStep,
  blocksResultsWithoutLocation,
  LOCATION_STEP,
  MIN_PLACE_LOADING_MS,
  placeWriteStillValid,
  showBottomBar,
  skipLocationChanges,
} from '@/app/(app)/features/search/v2/guide-rules';
import {
  CLEAR_LOCATION_CHANGES,
  isPickedPlace,
  type PlaceBeforeChange,
} from '@/app/(app)/features/search/v2/landing';
import { isEverywhereLocation } from '@/app/(app)/shared/lib/search-utils';
import {
  nothingFitsOf,
  otherChanges,
  type V2Changes,
  visibleOptions,
} from '@/app/(app)/features/search/v2/v2-contract';

import { useAppConfig } from '../../hooks/use-app-config';
import { useFlag } from '../../hooks/use-flag';
import {
  CHANGE_PLACE_INPUT_ID,
  LOCATION_INPUT_ID,
  SEARCH_DIALOG_ID,
  SEARCH_INPUT_ID,
} from '../../lib/constants';
import { releaseFocusProxy } from '../../lib/focus-proxy';
import { cn } from '../../lib/utils';
import {
  searchCoordinatesAtom,
  searchLocationAtom,
  searchRegionAtom,
  userCoordinatesAtom,
} from '../../store/search';
import { LocationSearchBar } from './location-search-bar';
import { SearchNeedInput } from './search-need-form';

const CARD_SCROLL_CLASS = 'overflow-y-auto overscroll-contain scroll-pb-24';
const CARD_INNER_SCROLL_CLASS = 'overflow-hidden';

const GUIDE_RETURN_FOCUS_SELECTOR =
  '[data-testid="search-trigger"], [data-testid="results-search-submit"]';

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
  const { t } = useTranslation('common');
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
          const guide = event.currentTarget as HTMLElement;
          const target = focusId ? document.getElementById(focusId) : null;
          (target ?? guide).focus();
          releaseFocusProxy();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          requestAnimationFrame(() => {
            const idle =
              !document.activeElement ||
              document.activeElement === document.body;
            if (idle) focusFirstVisible(GUIDE_RETURN_FOCUS_SELECTOR);
          });
        }}
        onInteractOutside={(event) => {
          if (keepsGuideOpen(event.target)) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (onEscape?.()) event.preventDefault();
        }}
      >
        <DialogTitle className="sr-only">
          {t('ui.guide.title', 'Find help')}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {t(
            'ui.guide.intro',
            'One question at a time. You can see your results at any step.',
          )}
        </DialogDescription>
        <div
          aria-hidden="true"
          data-testid="guide-top-bar"
          className="fixed inset-x-0 top-0 z-[55] h-[3.25rem] border-b border-gray-200 bg-white sm:hidden"
        />
        <DialogClose
          data-testid="guide-close"
          className="absolute top-4 right-4 z-30 flex size-9 cursor-pointer items-center justify-center rounded-lg after:absolute after:-inset-1 after:content-[''] max-sm:fixed max-sm:top-2 max-sm:right-auto max-sm:left-2 max-sm:z-[56] max-sm:h-11 max-sm:w-auto max-sm:min-w-11 max-sm:gap-1 max-sm:px-3 max-sm:text-sm max-sm:font-semibold"
        >
          <X className="size-5 max-sm:hidden" aria-hidden="true" />
          <ArrowLeft className="size-5 sm:hidden" aria-hidden="true" />
          <span className="sr-only max-sm:hidden">
            {t('v2_close', 'Close')}
          </span>
          <span className="sm:hidden">{t('v2_back', 'Back')}</span>
        </DialogClose>
        <SafeExitLink
          testId="guide-quick-exit"
          className={cn(
            'sr-only focus:not-sr-only focus:absolute focus:top-4 focus:right-16 focus:z-[61] focus:flex focus:h-9 focus:items-center focus:gap-1 focus:rounded-lg focus:px-3 focus:text-sm focus:font-semibold max-sm:focus:fixed max-sm:focus:top-2 max-sm:focus:right-2 max-sm:focus:h-11',
            QUICK_EXIT_CLASSNAME,
          )}
        />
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
  const { t } = useTranslation('common');
  return (
    <section
      aria-label={t('ui.guide.region', 'Questions about your search')}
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

export function GuideSkeleton({ grid = false }: { grid?: boolean }) {
  const bar = 'rounded-lg bg-gray-200 motion-safe:animate-pulse';
  return (
    <div
      aria-hidden="true"
      className="flex flex-col gap-3"
      data-testid="guide-skeleton"
    >
      <div className={cn(bar, 'h-8 w-3/4')} />
      <div className={grid ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-2'}>
        {Array.from({ length: grid ? 4 : 3 }, (_, i) => (
          <div key={i} className={cn(bar, 'h-12 w-full')} />
        ))}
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
  const { t } = useTranslation('common');
  const appConfig = useAppConfig();
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const userCoordinates = useAtomValue(userCoordinatesAtom);
  const [isPending, startTransition] = useTransition();
  const navigate = useNavigateAiSearch({
    setDialogOpen: setOpen,
    startTransition,
  });
  const [needError, setNeedError] = useState(false);
  const closeGuide = useCallback(() => setOpen(false), [setOpen]);
  useCloseOnBack(true, closeGuide);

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
      onClose={() => {
        setOpen(false);
        dropOverlayEntry();
      }}
    >
      <form
        onSubmit={submitNeed}
        className="flex flex-col gap-2"
        aria-busy={isPending}
      >
        <SearchNeedInput
          inputId={SEARCH_INPUT_ID}
          busy={isPending}
          onChange={() => setNeedError(false)}
        />
        {needError && (
          <p role="alert" className="text-red-700 font-semibold">
            {t('ui.guide.need_first', 'Tell us what you need help with first.')}
          </p>
        )}
      </form>
    </GuideShell>
  );
}

export function SearchGuideFromUrl({
  placement = 'dialog',
  replacedPlace,
}: {
  placement?: 'dialog' | 'page';
  replacedPlace?: PlaceBeforeChange | null;
} = {}) {
  const onPage = placement === 'page';
  const { t } = useTranslation('common');
  const skipToResults = t('v2_skip_to_results', 'Skip to results');
  const { data, isFetching, error, query, refetch } = useV2Search();
  const {
    params,
    asked,
    crisis,
    needs,
    notNeeded,
    unanswered,
    foreignUrgency,
  } = useV2Url();
  const {
    answer: answerWrite,
    toResults,
    write,
    isPending: isWriting,
  } = useV2Navigate('replace');
  const followUp = useFollowUpSafety();
  const writeAnswer: typeof answerWrite = (q, picked, extra, how) => {
    trackQuestionAnswered(q, picked);
    answerWrite(q, picked, extra, how);
  };
  const searchLocation = useAtomValue(searchLocationAtom);
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const setFlagged = useSetAtom(flaggedAtom);
  const setSkipped = useSetAtom(skippedQuestionAtom);
  const requireLocation = useFlag('requireUserLocation');
  const [locationError, setLocationError] = useState(false);
  const [placeSaving, setPlaceSaving] = useState(false);
  const placeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(placeTimer.current), []);
  const placeUnwritten = useRef(false);
  const paramsKey = params.toString();
  const currentParams = useRef(paramsKey);
  currentParams.current = paramsKey;
  useEffect(() => {
    clearTimeout(placeTimer.current);
    placeUnwritten.current = false;
    setPlaceSaving(false);
  }, [paramsKey]);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const { view, emergencyQ } = useCrisis();
  const answered = useAnswerCount();
  const { canGoBack, back } = useAnswerBack('guide');
  const v2 = guideQuestionOf(data, answered);
  const place = {
    requireLocation,
    urlLocation: params.get('location'),
    urlCoords: params.get('coords'),
    searchLocation,
    searchCoordinates,
    searchRegion,
  };
  const hasLocation = hasSavedLocation(place);
  const locationDone =
    hasSavedLocation({ ...place, replacedPlace }) ||
    asked.includes(LOCATION_STEP);
  const awaitsNewPlace =
    Boolean(replacedPlace) &&
    blocksResultsWithoutLocation({ requireLocation, hasLocation });
  const used = answered;
  const hasGuideQuestion = v2 !== undefined;
  const showLocation =
    placeSaving ||
    (!emergencyQ &&
      asksLocationStep({
        locationDone,
        isEmergency: false,
        used,
        onPage,
        hasGuideQuestion,
        requireLocation,
      }));
  const question =
    v2 && !showLocation && canonicalType(v2.type) !== 'need' ? v2 : undefined;
  const card = question ? toCardQuestion(question) : undefined;
  const style = card ? QUESTION_STYLES[card.type ?? 'subtle'] : undefined;
  const isPending = isFetching || isWriting;
  const busy = isPending || placeSaving;
  const backButton = canGoBack ? (
    <BackButton className="mt-[5px] -ml-2" disabled={false} onClick={back} />
  ) : null;
  const { picks, toggle, clear } = useAnswerPicks(
    question?.id,
    preselectedLabels(card),
  );
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [question?.id]);
  const confirmsPreticks = sameLabels(picks, preselectedLabels(card));
  const { shown: shownAnswers, hidden: hiddenCount } = visibleOptions(
    { id: question?.id, placement: question?.placement },
    (card?.answers ?? []).map((a) => ({ ...a, value: a.value ?? a.label })),
    showAll,
  );
  const foldsOther = Boolean(question?.allow_other) && !showAll;
  const canSkip = !showLocation || !requireLocation;
  const canSayNone =
    onPage &&
    picks.length === 0 &&
    Boolean(question) &&
    question!.none_of_these &&
    question!.options.some((o) => o.parameter === 'needs');
  const showBar = picks.length > 0 || (onPage && canSkip);
  const showMore = question && (hiddenCount > 0 || foldsOther) && (
    <Button
      variant="link"
      type="button"
      className="h-auto min-h-11 shrink-0 justify-self-start self-start px-1 text-base font-semibold underline max-sm:text-sm"
      data-testid="show-more-options"
      onClick={() => setShowAll(true)}
    >
      {hiddenCount > 0
        ? t('v2_show_more_count', {
            count: hiddenCount,
            defaultValue: `Show more (${hiddenCount})`,
          })
        : t('v2_show_more', 'Show more')}
    </Button>
  );
  const nothingFits = nothingFitsOf(v2, needs, notNeeded);
  const finished =
    Boolean(data) &&
    !isPending &&
    !awaitsNewPlace &&
    (view !== 'none' || (!nothingFits && !showLocation && !question));
  const waiting = (!data && !error) || finished;

  const shownIds = useRef(new Set<string>());
  useEffect(() => {
    if (!question || shownIds.current.has(question.id)) return;
    shownIds.current.add(question.id);
    trackQuestionShown(question);
  }, [question?.id]);

  const stepKey = showLocation ? LOCATION_STEP : (question?.id ?? 'none');
  useEffect(() => {
    if (!replacedPlace) headingRef.current?.focus({ preventScroll: true });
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
    placeUnwritten.current = true;
    placeTimer.current = setTimeout(() => {
      if (
        placeWriteStillValid({
          scheduledParams,
          currentParams: currentParams.current,
        })
      ) {
        placeUnwritten.current = false;
        if (everywhere) toResults(changes);
        else write(changes);
      }
      setPlaceSaving(false);
    }, MIN_PLACE_LOADING_MS);
    return () => {
      clearTimeout(placeTimer.current);
      placeUnwritten.current = false;
      setPlaceSaving(false);
    };
  }, [searchLocation]);
  useEffect(() => {
    wasShowingLocation.current = showLocation;
  });

  useEffect(() => {
    if (!finished || placeUnwritten.current) return;
    if (onPage) toResults({}, 'replace');
    else write({ refine: null }, 'replace');
  }, [finished]);

  if (!query || finished) return null;

  const closeGuide = () => write({ refine: null });
  const noneOfThese = () => {
    if (!question) return;
    clear();
    writeAnswer(question, [], {}, 'none');
  };
  const answerQuestion = (labels: string[]) => {
    if (!question) return;
    clear();
    writeAnswer(
      question,
      labels.map((l) => valueOfLabel(question, l)),
    );
  };
  const seeResults = () => {
    if (awaitsNewPlace) {
      return document.getElementById(CHANGE_PLACE_INPUT_ID)?.focus();
    }
    if (blocksResultsWithoutLocation({ requireLocation, hasLocation })) {
      return setLocationError(true);
    }
    if (showLocation) return toResults(skipLocationChanges(asked));
    if (question) setSkipped({ query, id: question.id });
    return toResults();
  };
  const backToSearch = () => {
    write({
      refine: null,
      needs: null,
      not_needed: null,
      unanswered: null,
      passed_needs: null,
      urgency: null,
      crisis: null,
      asked: null,
    });
    setTimeout(() => document.getElementById(SEARCH_INPUT_ID)?.focus(), 0);
  };
  const submitOther = (text: string) => {
    clear();
    setFlagged((prev) => [...prev, text]);
    const picked = question ? picks.map((l) => valueOfLabel(question, l)) : [];
    const changes = otherChanges(question, params.get('query'), text, {
      needs,
      notNeeded,
      unanswered,
    });
    void followUp(text, {
      crisis,
      urgency: params.get('urgency'),
      foreignUrgency,
    }).then((safety) => {
      if (!safety) return;
      if (question) writeAnswer(question, picked, { ...changes, ...safety });
      else write({ ...changes, ...safety });
    });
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
                {t('ui.guide.back', 'Back to search')}
              </Button>
              <p className="text-muted-foreground text-sm">
                {t('ui.guide.your_search', 'Your search:')}{' '}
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
              {t('search.looking_at_search')}
            </>
          )}
        </p>

        {data && (showLocation || card) && (
          <div className="relative" data-testid="guide-step-body">
            {data && busy && (
              <div className="absolute inset-0 z-10 bg-white">
                <GuideSkeleton grid={onPage} />
              </div>
            )}
            <div
              className={cn('flex flex-col gap-4', data && busy && 'invisible')}
              inert={data && busy ? true : undefined}
            >
              {showLocation && (
                <div
                  className={cn(
                    CARD_SURFACE,
                    'flex flex-col gap-3 p-3',
                    QUESTION_TINT,
                  )}
                >
                  <div className="flex items-start gap-2">
                    {backButton}
                    <div className="min-w-0 flex-1">
                      <h2
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-2xl font-semibold outline-none"
                      >
                        {t('ui.guide.where', 'Where should we look?')}
                      </h2>
                    </div>
                  </div>
                  {requireLocation && (
                    <p>
                      {t(
                        'ui.guide.need_location',
                        'We need your location to show services you can use.',
                      )}
                    </p>
                  )}
                  <LocationSearchBar
                    inputId={LOCATION_INPUT_ID}
                    listClassName="z-30 rounded-md border border-gray-300 shadow-lg"
                    myLocationInline
                    anchorList="input"
                    commitAfterLoad
                    rankEverywhere
                    large={onPage}
                    excludeEverywhere={requireLocation}
                    className="w-full"
                  />
                  {locationError && (
                    <p
                      role="alert"
                      className="border-red-700 text-red-700 rounded-lg border bg-red-50 p-3 font-semibold"
                    >
                      {t(
                        'ui.guide.add_location',
                        'Add your location to continue. We can only show services where you are.',
                      )}
                    </p>
                  )}
                </div>
              )}

              {card && style && question && (
                <div
                  className={cn(
                    CARD_SURFACE,
                    'flex flex-col gap-3 p-3',
                    QUESTION_TINT,
                  )}
                  aria-busy={isPending}
                  data-testid="guide-question-box"
                >
                  <div className="flex items-start gap-2">
                    {backButton}
                    <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-2">
                      <div className="min-w-0 flex-1">
                        <h2
                          ref={headingRef}
                          id="guide-question"
                          tabIndex={-1}
                          className="text-2xl font-semibold outline-none"
                        >
                          {card.text}
                        </h2>
                      </div>
                      <AnswersInfo key={question.id} answers={card.answers} />
                    </div>
                  </div>
                  <div
                    role="group"
                    aria-labelledby="guide-question"
                    className={
                      onPage
                        ? 'grid grid-cols-2 gap-2 [&>:not([data-testid=option-card])]:col-span-2'
                        : 'flex flex-col gap-2'
                    }
                  >
                    {shownAnswers.map((option) => {
                      const on = picks.includes(option.label);
                      return (
                        <OptionCard key={option.label} className={style.button}>
                          <button
                            type="button"
                            disabled={isPending}
                            aria-pressed={card.multi ? on : undefined}
                            className={cn(
                              'group flex min-h-12 w-full grow cursor-pointer items-start gap-3 rounded-lg bg-transparent px-3 py-3 text-left font-medium disabled:opacity-60',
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
                            </span>
                          </button>
                        </OptionCard>
                      );
                    })}
                    {showMore}
                    {question.allow_other && !foldsOther && (
                      <OtherBox
                        key={question.id}
                        placeholder={t('v2_other_own', 'Other: type your own')}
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

        {nothingFits && !showLocation && !busy && (
          <NothingFitsCard onSubmit={submitOther} />
        )}

        {data && (
          <p
            className="sr-only"
            role="status"
            data-testid="guide-results-count"
          >
            {t('ui.guide.found_so_far', {
              defaultValue: '{{results}} found so far.',
              results: resultCount(t, totalOf(data)),
            })}
          </p>
        )}
      </GuideRegion>

      {showBottomBar({ waiting, showBar, isPending, placeSaving }) && (
        <div
          className={cn(
            'flex min-h-11 flex-wrap items-center justify-between gap-3',
            onPage
              ? 'shrink-0 -mx-5 border-t bg-white px-5 pt-3 max-sm:gap-2'
              : 'sticky -bottom-5 z-10 -mx-5 -mb-5 border-t bg-white px-5 py-3 max-sm:flex-nowrap max-sm:gap-2 max-sm:-bottom-[calc(1.25rem+var(--exit-room))] max-sm:-mb-[calc(1.25rem+var(--exit-room))] max-sm:pb-[calc(0.75rem+var(--exit-room))]',
          )}
        >
          {picks.length > 0 && question && (
            <Button
              type="button"
              disabled={isPending}
              className="h-auto min-h-11 flex-1 rounded-lg px-5 text-base font-semibold"
              data-testid="guide-continue"
              onClick={() => answerQuestion(picks)}
            >
              {confirmsPreticks
                ? t('v2_looks_good', 'Looks good')
                : t('ui.continue', 'Continue')}
            </Button>
          )}
          {onPage && canSkip && picks.length === 0 && (
            <div className="flex flex-1 items-center gap-2 max-sm:gap-1.5">
              {canSayNone && (
                <Button
                  variant="outline"
                  type="button"
                  disabled={isPending}
                  className="border-control-border h-auto min-h-11 rounded-lg bg-white px-5 text-base font-semibold max-sm:px-3"
                  data-testid="guide-none-of-these"
                  onClick={noneOfThese}
                >
                  {t('v2_none_of_these', 'None of these')}
                </Button>
              )}
              <Button
                type="button"
                disabled={isWriting}
                className="ml-auto h-auto min-h-11 rounded-lg px-5 text-base font-semibold max-sm:px-3"
                data-testid="guide-see-results"
                onClick={seeResults}
              >
                {skipToResults}
              </Button>
            </div>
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
