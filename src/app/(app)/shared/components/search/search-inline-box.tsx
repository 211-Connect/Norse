'use client';

import { locationState } from '../../lib/location-draft';
import { searchDistance } from '@/types/areaSearch';
import { primeKeyboard } from '@/app/(app)/shared/lib/prime-keyboard';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { ArrowUp, Loader2, Search } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import {
  ReactNode,
  RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { searchClearedAtom } from '@/app/(app)/features/search/components/search-follow-up';
import { useEffectiveSearchParams } from '@/app/(app)/features/search/context/fixed-search-context';
import { useNavigateAiSearch } from '@/app/(app)/features/search/hooks';
import {
  columnPlaceHostAtom,
  locationCardHostAtom,
  mapSearchHostAtom,
} from '@/app/(app)/features/search/v2/desktop-slots';
import {
  canSubmitSearch,
  runsEmptySearch,
  resultsBlockedWithoutPlace,
} from '@/app/(app)/features/search/v2/guide-rules';
import { v2QueryText } from '@/app/(app)/features/search/utils/v2-query-text';
import {
  CLEAR_LOCATION_CHANGES,
  emptyPlaceEnter,
} from '@/app/(app)/features/search/v2/landing';
import { TypedTownLineView } from '@/app/(app)/features/search/components/typed-town-line';
import { RESULTS_NOTE_BOX } from '@/app/(app)/features/search/components/results-note';
import {
  useV2Navigate,
  useV2Search,
} from '@/app/(app)/features/search/v2/use-v2-search';
import {
  resultsNavigationsAtom,
  useReportResultsLoading,
} from '@/app/(app)/features/search/v2/results-loading';
import {
  appliedPlaceLine,
  townCorrectionOf,
  typedAddressOf,
  typedTownLine,
} from '@/app/(app)/features/search/v2/v2-typed-town';
import { V2_MAX_QUERY_LENGTH } from '@/app/(app)/features/search/v2/query-length';
import { suggestionPickChanges } from '@/app/(app)/features/search/v2/landing';
import { useTrackV2Search } from '@/app/(app)/features/search/v2/use-track-v2-search';
import { useSearchLocationPayload } from '@/app/(app)/shared/hooks/use-search-location-payload';

import { useAppConfig } from '../../hooks/use-app-config';
import { useFlag } from '../../hooks/use-flag';
import {
  POINTER_OR_SCROLL_EVENTS,
  useOnPointerDownOutside,
} from '../../hooks/use-on-pointer-down-outside';
import {
  HEADER_ID,
  LOCATION_INPUT_ID,
  SEARCH_INPUT_ID,
  SEARCH_CONTAINER_ID,
  SEARCH_STUCK_ATTRIBUTE,
} from '../../lib/constants';
import { isPlaceComma, radiusLead } from '../../lib/radius-phrase';
import { isEverywhereLocation } from '../../lib/search-utils';
import {
  headerBottom,
  phoneStackBottom,
  searchBarSticks,
} from '../../lib/sticky-stack';
import { cn } from '../../lib/utils';
import {
  searchCoordinatesAtom,
  searchDistanceAtom,
  searchLocationAtom,
  searchRegionAtom,
  searchAtom,
  searchTermAtom,
} from '../../store/search';
import {
  HEADER_LEAVING_ATTRIBUTE,
  HEADER_SHRINK_VAR,
  headerShrinkFor,
  PAGE_SCROLLS_QUERY,
  SIDEWAYS_TABLET_QUERY,
  UPRIGHT_TABLET_QUERY,
} from '../../lib/tablet-header';
import { EARLY_SEARCH_ATTRIBUTE } from '../../lib/early-search';
import { shownPlaceOf } from '../../lib/shown-place';
import { LocationSearchBar } from './location-search-bar';
import { needBoxTexts } from './need-texts';
import { QueryLengthNote } from './query-length-note';
import { useCollapseOnOutsideInteraction } from './use-collapse-on-outside-interaction';
import { useEarlySearch } from './use-early-search';
import { useExitTransition } from './use-exit-transition';
import { useMainSearchLayoutContext } from './main-search-layout/main-search-layout-context';
import { useNeedSuggestions } from './use-need-suggestions';
import { FittedText } from './fitted-text';
import { HELD_ROW_SELECTOR, useHeldHeight } from './use-held-height';

const COLLAPSE_SCROLL_PX = 40;
const SETTLED_ICON_PX = 12;
const SUGGESTIONS_EXIT_MS = 200;
const KEEP_EXPANDED_SELECTOR = `#${HEADER_ID}, [data-dismiss-keep], [role="listbox"]`;

const PHONE_BAR_PADDING_PX = 6;

export function SearchInlineBox({
  belowSearch,
  locationAside,
  searchAside,
  searchFocusAside,
  className,
}: {
  belowSearch?: ReactNode;
  locationAside?: ReactNode;
  searchAside?: ReactNode;
  searchFocusAside?: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const appConfig = useAppConfig();
  const { setSearch } = useMainSearchLayoutContext();
  const searchTerm = useAtomValue(searchTermAtom);
  const searchLocation = useAtomValue(searchLocationAtom);
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const distance = useAtomValue(searchDistanceAtom);
  const params = useSearchParams();
  const effectiveParams = useEffectiveSearchParams();
  const { data, isFetching, isPlaceholderData } = useV2Search();
  const navigating = useAtomValue(resultsNavigationsAtom) > 0;
  const { write, toResults } = useV2Navigate();
  const track = useTrackV2Search();
  const appliedTown = appliedPlaceLine(data);
  const typedAddress = typedAddressOf(data, appConfig?.search?.defaultRadius);
  const townLine = typedTownLine(data);
  const placeRegion = typedAddress ? '' : searchRegion;
  const place = appliedTown?.place ?? searchLocation;
  const shownPlace = shownPlaceOf(place, {
    isArea: typedAddress ? false : Boolean(appliedTown || searchRegion),
  });
  const wholePlace = shownPlaceOf(place, { isArea: true });
  const lead =
    locationAside &&
    (typedAddress || searchCoordinates?.length === 2 || searchRegion)
      ? radiusLead(
          placeRegion,
          searchDistance(
            typedAddress?.miles ?? distance,
            Boolean(placeRegion),
          ) ?? 0,
        )
      : null;
  const placeComma = lead && isPlaceComma(lead) ? lead : null;
  const requireLocation = useFlag('requireUserLocation');
  const [locationError, setLocationError] = useState(false);
  const locationPayload = useSearchLocationPayload();
  const unknownPlace =
    Boolean(searchLocation) &&
    searchLocation !== params?.get('location') &&
    !searchCoordinates?.length &&
    !searchRegion &&
    !isEverywhereLocation(searchLocation);
  const [unknownPlaceError, setUnknownPlaceError] = useState(false);
  const [isPending, startTransition] = useTransition();
  useReportResultsLoading(isPending, true);
  const loading = isPending || navigating || isFetching;
  const [isBusy, setIsBusy] = useState(false);
  const [editingLocation, setEditingLocation] = useState(false);
  const locationButtonRef = useRef<HTMLButtonElement>(null);
  const columnButtonRef = useRef<HTMLButtonElement>(null);
  const columnHost = useAtomValue(columnPlaceHostAtom);
  const [openedFromColumn, setOpenedFromColumn] = useState(false);
  const editingInColumn =
    editingLocation && openedFromColumn && columnHost !== null;
  const editingInLine = editingLocation && !editingInColumn;
  const navigate = useNavigateAiSearch({ startTransition });
  const locationRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const store = useStore();
  const searchBeforeEdit = useRef(store.get(searchAtom));
  useHeldHeight(formRef);
  const [scrolledPast, setScrolledPast] = useState(false);
  const [barTop, setBarTop] = useState(0);
  const [searchOpened, setSearchOpened] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeSearch = useCallback(() => setSearchOpened(false), []);
  const searchOpenedRef = useRef(false);
  searchOpenedRef.current = searchOpened;
  const suggestionsMounted = useExitTransition(
    searchOpened,
    SUGGESTIONS_EXIT_MS,
  );
  const collapseSearch = useCallback(() => {
    setSearchOpened(false);
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.id === SEARCH_INPUT_ID) {
      focused.blur();
    }
  }, []);
  useCollapseOnOutsideInteraction({
    insideRef: rootRef,
    keepSelector: KEEP_EXPANDED_SELECTOR,
    isExpanded: () =>
      searchOpenedRef.current || document.activeElement?.id === SEARCH_INPUT_ID,
    onCollapse: collapseSearch,
    scrollLimitPx: COLLAPSE_SCROLL_PX,
  });
  useEffect(() => {
    const phone = window.matchMedia('(max-width: 767.98px)');
    const root = document.documentElement;
    const pageScrolls = window.matchMedia(PAGE_SCROLLS_QUERY);
    const sideways = window.matchMedia(SIDEWAYS_TABLET_QUERY);
    const upright = window.matchMedia(UPRIGHT_TABLET_QUERY);
    const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const read = () => {
      root.toggleAttribute(
        SEARCH_STUCK_ATTRIBUTE,
        pageScrolls.matches && window.scrollY > 0,
      );
      const list = document.getElementById(SEARCH_CONTAINER_ID);
      const shrink = sideways.matches
        ? headerShrinkFor(
            list?.scrollTop ?? 0,
            document.getElementById(HEADER_ID)?.offsetHeight ?? 0,
            lessMotion.matches,
          )
        : 0;
      root.style.setProperty(HEADER_SHRINK_VAR, `${shrink}px`);
      root.toggleAttribute(HEADER_LEAVING_ATTRIBUTE, shrink > 0);
      const form = formRef.current;
      const rowTakesOver = upright.matches && form?.closest(HELD_ROW_SELECTOR);
      if (rowTakesOver || !form?.getClientRects().length) {
        return setScrolledPast(false);
      }
      const top = headerBottom();
      setBarTop(top);
      const lead = phone.matches ? PHONE_BAR_PADDING_PX : 0;
      setScrolledPast(
        searchBarSticks(form.getBoundingClientRect().top, top + lead),
      );
    };
    read();
    const options = { passive: true, capture: true };
    document.addEventListener('scroll', read, options);
    window.addEventListener('resize', read);
    phone.addEventListener('change', read);
    const observer = new ResizeObserver(read);
    const header = document.getElementById(HEADER_ID);
    if (header) observer.observe(header);
    observer.observe(document.body);
    return () => {
      document.removeEventListener('scroll', read, options);
      window.removeEventListener('resize', read);
      phone.removeEventListener('change', read);
      observer.disconnect();
      root.removeAttribute(SEARCH_STUCK_ATTRIBUTE);
      root.style.removeProperty(HEADER_SHRINK_VAR);
      root.removeAttribute(HEADER_LEAVING_ATTRIBUTE);
    };
  }, []);
  useEffect(() => {
    const { style } = document.documentElement;
    style.scrollPaddingTop = scrolledPast
      ? `calc(${phoneStackBottom()}px + 1.5rem)`
      : '';
    style.scrollPaddingBottom = '5rem';
    return () => {
      style.scrollPaddingTop = '';
      style.scrollPaddingBottom = '';
    };
  }, [scrolledPast]);
  const uncommittedPlace = useRef(false);
  const awaitingPlace = useRef(false);
  const lastLocation = useRef(searchLocation);
  const commitRef = useRef<(() => void) | null>(null);
  const [placeRetry, setPlaceRetry] = useState(0);
  const commitTypedPlace = () => {
    if (!editingLocation || !uncommittedPlace.current) return false;
    uncommittedPlace.current = false;
    awaitingPlace.current = true;
    commitRef.current?.();
    return true;
  };
  const placeCommitted = (value: string) => {
    if (!awaitingPlace.current) return;
    awaitingPlace.current = false;
    if (value === lastLocation.current) setPlaceRetry((tries) => tries + 1);
  };
  const dropClearedLocation = () => {
    if (!searchLocation && params?.get('location')) {
      write(CLEAR_LOCATION_CHANGES, 'replace');
    }
  };
  const restorePickedPlace = () => {
    if (!unknownPlace) return;
    const before = searchBeforeEdit.current;
    lastLocation.current = before.searchLocation;
    uncommittedPlace.current = false;
    setSearch((prev) => ({
      ...prev,
      ...locationState(before),
      prevSearchLocation: before.prevSearchLocation,
    }));
  };
  const leaveLocation = () => {
    dropClearedLocation();
    restorePickedPlace();
    setEditingLocation(false);
  };
  const closeLocation = () => {
    awaitingPlace.current = false;
    setEditingLocation(false);
    const opener = editingInColumn ? columnButtonRef : locationButtonRef;
    requestAnimationFrame(() => opener.current?.focus());
  };
  const openLocation = (fromColumn = false) => {
    if (!unknownPlace) searchBeforeEdit.current = store.get(searchAtom);
    setOpenedFromColumn(fromColumn);
    setEditingLocation(true);
    requestAnimationFrame(() =>
      document.getElementById(LOCATION_INPUT_ID)?.focus(),
    );
  };
  const enterOnPlaceBox = (event: React.KeyboardEvent) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    const action = emptyPlaceEnter({
      typed: input.value,
      highlighted: input.hasAttribute('aria-activedescendant'),
      requireLocation,
    });
    if (action === 'ignore') return;
    event.preventDefault();
    event.stopPropagation();
    if (action === 'ask') return setLocationError(true);
    if (params?.get('location') || params?.get('coords')) {
      write(CLEAR_LOCATION_CHANGES, 'replace');
    }
    closeLocation();
  };
  useOnPointerDownOutside(locationRef, leaveLocation, {
    active: editingLocation,
    events: POINTER_OR_SCROLL_EVENTS,
    keepSelector: '[data-dismiss-keep]',
  });

  const setCleared = useSetAtom(searchClearedAtom);
  const cardHost = useAtomValue(locationCardHostAtom);
  const mapSearchHost = useAtomValue(mapSearchHostAtom);

  const onChange = (value: string) => {
    if (!value.trim()) setCleared(true);
    setSearchOpened(true);
    setSearch((prev) => ({
      ...prev,
      query: value,
      queryType: 'text',
      organizationId: '',
      href: '',
      target: '',
      searchTerm: value,
      queryLabel: value,
    }));
  };

  const askForRequiredLocation = () => {
    const placeNeeded = resultsBlockedWithoutPlace({
      requireLocation,
      urlLocation: params?.get('location') ?? null,
      urlCoords: params?.get('coords') ?? null,
      searchLocation,
      searchCoordinates,
      searchRegion,
    });
    if (!placeNeeded) return false;
    setLocationError(true);
    openLocation();
    return true;
  };

  const {
    comboboxProps,
    list: suggestionList,
    dismiss: dismissSuggestions,
  } = useNeedSuggestions({
    inputId: SEARCH_INPUT_ID,
    value: searchTerm,
    onChange,
    busy: isBusy || isPending,
    mounted: suggestionsMounted,
    onPick: (option) => {
      closeSearch();
      void track({ query: option.value, queryType: option.queryType });
      if (!askForRequiredLocation()) collapseSearch();
      toResults(suggestionPickChanges(option, params ?? new URLSearchParams()));
    },
  });

  useEarlySearch({
    value: searchTerm,
    restore: (typed) => {
      onChange(typed);
      if (document.activeElement?.id !== SEARCH_INPUT_ID) closeSearch();
    },
    submit: () => formRef.current?.requestSubmit(),
  });

  const submitted = useRef<string | null>(null);
  const urlSearch = params?.toString() ?? '';
  useEffect(() => {
    submitted.current = null;
  }, [urlSearch]);

  const submit = async (typed = false) => {
    const query = searchTerm.trim();
    const pageHasQuery = Boolean(v2QueryText(effectiveParams));
    if (!query && !runsEmptySearch({ typed, pageHasQuery })) {
      return;
    }
    const search = JSON.stringify([query, searchLocation]);
    const alreadySubmitted = submitted.current === search;
    if (!canSubmitSearch({ alreadySubmitted, isBusy })) {
      return;
    }
    if (askForRequiredLocation()) return;
    setLocationError(false);
    setUnknownPlaceError(unknownPlace);
    if (unknownPlace) return openLocation();
    submitted.current = search;
    setIsBusy(true);
    setCleared(false);
    navigate({
      allowEmpty: !query,
      placeOnly: !typed,
      locationPayload: locationPayload(),
    });
    setIsBusy(false);
    if (window.matchMedia('(max-width: 767.98px)').matches) {
      document.getElementById(SEARCH_INPUT_ID)?.blur();
      closeSearch();
    }
  };

  useEffect(() => {
    if (lastLocation.current === searchLocation) return;
    lastLocation.current = searchLocation;
    uncommittedPlace.current = false;
    awaitingPlace.current = false;
    if (editingLocation) {
      closeLocation();
      void submit();
    }
  }, [searchLocation]);

  useEffect(() => {
    if (placeRetry === 0) return;
    closeLocation();
    void submit();
  }, [placeRetry]);

  const placeEditor = (
    <div
      className="w-full"
      ref={locationRef}
      onInput={(event) => {
        uncommittedPlace.current = Boolean(
          (event.target as HTMLInputElement).value.trim(),
        );
      }}
      onKeyDownCapture={(event) => {
        if (event.key === 'Enter') return enterOnPlaceBox(event);
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        dropClearedLocation();
        restorePickedPlace();
        closeLocation();
      }}
    >
      <LocationSearchBar
        inputId={LOCATION_INPUT_ID}
        className="w-full"
        anchorList="input"
        commitAfterLoad
        rankEverywhere
        clearTo="empty"
        myLocationInList
        commitRef={commitRef}
        onCommitted={placeCommitted}
        onUncommitted={(typed) => {
          lastLocation.current = typed;
          uncommittedPlace.current = Boolean(typed.trim());
        }}
      />
    </div>
  );

  const placeButton = (
    ref: RefObject<HTMLButtonElement | null>,
    fromColumn: boolean,
  ) => (
    <button
      ref={ref}
      type="button"
      aria-label={
        wholePlace ? `Change location, now ${wholePlace}` : 'Add your location'
      }
      className="text-primary relative max-w-full min-w-0 cursor-pointer text-left font-medium underline after:absolute after:inset-x-0 after:-inset-y-3 after:content-['']"
      title={wholePlace || undefined}
      onClick={() => openLocation(fromColumn)}
    >
      <FittedText
        whole={wholePlace || 'Add your location'}
        short={shownPlace || 'Add your location'}
      />
    </button>
  );

  const columnPlace = (
    <div className="rounded-lg border px-3 py-2 text-sm">
      {editingInColumn ? placeEditor : placeButton(columnButtonRef, true)}
    </div>
  );

  const placeControls = (
    <>
      {locationError && (
        <p role="alert" className="text-red-700 text-sm font-semibold">
          Add your location to continue. We can only show services where you
          are.
        </p>
      )}
      {unknownPlaceError && unknownPlace && (
        <p role="alert" className="text-red-700 text-sm font-semibold">
          {t('search.place_not_found')}
        </p>
      )}
      <div
        className={cn(
          'flex w-full items-baseline gap-x-1 gap-y-1 text-sm',
          !cardHost && 'md:max-lg:relative md:max-lg:z-30 md:max-lg:h-11',
          !cardHost &&
            (editingInLine
              ? 'md:max-lg:flex-nowrap md:max-lg:content-start md:max-lg:pt-1 md:max-lg:[&_[role=listbox]]:rounded-lg md:max-lg:[&_[role=listbox]]:border md:max-lg:[&_[role=listbox]]:shadow-lg'
              : 'md:max-lg:items-center'),
          editingInLine
            ? 'flex-wrap'
            : 'whitespace-nowrap group-data-[view=expert]/view:flex-wrap max-md:flex-wrap [&>*]:shrink-0 [&>[data-place]]:shrink',
        )}
        data-testid="search-serving-sentence"
        data-fit-line
      >
        {editingInLine ? (
          placeEditor
        ) : (
          <>
            <span
              className={cn(
                locationAside &&
                  shownPlace &&
                  !isEverywhereLocation(shownPlace) &&
                  '@max-[27.5rem]:sr-only',
              )}
            >
              {shownPlace && !isEverywhereLocation(shownPlace)
                ? t('search.serving_lead', 'Results serving')
                : t('search.from_lead', 'Results from')}
              {!shownPlace && ` ${t('search.everywhere_word', 'everywhere')}.`}
            </span>
            <span className="flex max-w-full min-w-0 items-baseline" data-place>
              {placeButton(locationButtonRef, false)}
              {placeComma && (
                <span className="@max-[27.5rem]:sr-only">
                  {t(placeComma.key, { defaultValue: placeComma.fallback })}
                </span>
              )}
            </span>
          </>
        )}
        {locationAside}
      </div>
      {townLine && !editingLocation && (
        <TypedTownLineView
          line={townLine}
          savedPlace={params?.get('location')}
          correction={townCorrectionOf(
            townLine,
            isPlaceholderData ? undefined : data?.corrected_query,
          )}
          onChange={write}
          className={townLine.kind === 'offer' ? RESULTS_NOTE_BOX : undefined}
        />
      )}
    </>
  );

  const searchRow = (
    <>
      <div className="relative flex w-full min-w-0 items-start gap-2">
        <form
          ref={formRef}
          data-dismiss-keep
          className={cn(
            'group relative h-9 w-full min-w-0 flex-1 overflow-clip [overflow-clip-margin:4px] transition-[height] duration-300 ease-out focus-within:h-auto motion-reduce:transition-none md:max-xl:h-11 md:max-xl:focus-within:h-auto',
            className,
          )}
          onSubmit={(event) => {
            event.preventDefault();
            if (awaitingPlace.current || commitTypedPlace()) return;
            dismissSuggestions();
            void submit(true);
          }}
        >
          <label htmlFor={SEARCH_INPUT_ID} className="sr-only">
            {needBoxTexts(appConfig.search.texts).title}
          </label>
          <div className="absolute inset-x-0 top-0 z-20 group-focus-within:static xl:group-has-[textarea:focus]/bar:flex xl:group-has-[textarea:focus]/bar:items-start xl:group-has-[textarea:focus]/bar:gap-2">
            {searchFocusAside && (
              <div
                className="hidden w-full xl:order-last xl:w-auto xl:shrink-0 xl:pt-1 xl:group-has-[textarea:focus]/bar:block"
                onMouseDown={(event) => event.preventDefault()}
              >
                {searchFocusAside}
              </div>
            )}
            <div className="xl:group-has-[textarea:focus]/bar:w-[21.25rem] xl:group-has-[textarea:focus]/bar:shrink-0">
              <div className="relative">
                <textarea
                  id={SEARCH_INPUT_ID}
                  rows={1}
                  value={searchTerm}
                  maxLength={V2_MAX_QUERY_LENGTH}
                  onChange={(event) => onChange(event.target.value)}
                  {...comboboxProps}
                  style={{ fieldSizing: 'content' } as React.CSSProperties}
                  className="border-control-border focus-visible:ring-primary focus:border-primary block max-h-9 min-h-9 w-full resize-none transition-[min-height,max-height] duration-300 ease-out motion-reduce:transition-none overflow-hidden rounded-lg border bg-white py-1 pr-9 pl-3 text-base leading-6 text-ellipsis whitespace-nowrap shadow-sm outline-none focus:max-h-40 focus:min-h-14 focus:overflow-y-auto focus:text-clip focus:whitespace-pre-wrap focus:py-3 focus:pr-14 focus:pl-4 focus:outline-none focus-visible:ring-2 focus-visible:outline-none md:focus:min-h-16 md:max-xl:max-h-11 md:max-xl:min-h-11 md:max-xl:py-2.5 md:max-xl:focus:max-h-40 md:max-xl:focus:min-h-16 md:max-xl:focus:py-3"
                  data-testid="search-inline-input"
                  {...{ [EARLY_SEARCH_ATTRIBUTE]: true }}
                />
                <button
                  type="submit"
                  aria-label="Search"
                  data-testid="results-search-submit"
                  disabled={isBusy || isPending}
                  data-dismiss-keep
                  onPointerDown={commitTypedPlace}
                  onMouseDown={(event) => event.preventDefault()}
                  aria-busy={loading}
                  className={cn(
                    "bg-primary text-primary-foreground absolute right-1.5 bottom-[7px] flex size-5 cursor-pointer transition-[width,height,bottom,right,border-radius] duration-300 ease-out motion-reduce:transition-none items-center justify-center rounded-full after:absolute after:-inset-2.5 after:content-[''] group-has-[textarea:focus]:right-2.5 group-has-[textarea:focus]:bottom-2.5 group-has-[textarea:focus]:size-9 group-has-[textarea:focus]:rounded-lg disabled:opacity-60 md:group-has-[textarea:focus]:right-3 md:group-has-[textarea:focus]:bottom-3",
                    loading && 'disabled:opacity-100',
                  )}
                >
                  {loading ? (
                    <Loader2
                      size={SETTLED_ICON_PX}
                      className="size-3 group-has-[textarea:focus]:size-5 motion-safe:animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <ArrowUp
                      size={SETTLED_ICON_PX}
                      className="size-3 group-has-[textarea:focus]:size-5"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </div>
              <QueryLengthNote value={searchTerm} />
            </div>
          </div>
        </form>
        {!mapSearchHost && searchAside}
      </div>
      {suggestionsMounted && (
        <div className="relative -mt-3 w-full xl:max-w-[21.25rem]">
          <div
            data-state={searchOpened ? 'open' : 'closed'}
            inert={!searchOpened}
            className="absolute inset-x-0 top-0 z-40 mt-1 rounded-lg has-[[role=listbox]]:border has-[[role=listbox]]:bg-white has-[[role=listbox]]:shadow-lg data-[state=closed]:pointer-events-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:fill-mode-forwards data-[state=closed]:duration-200 motion-reduce:animate-none"
          >
            {suggestionList}
          </div>
        </div>
      )}
    </>
  );

  return (
    <div
      ref={rootRef}
      className="group/bar flex w-full min-w-0 flex-col items-start gap-3"
      onFocus={(event) => {
        if (event.target.id === SEARCH_INPUT_ID) setSearchOpened(true);
      }}
    >
      {scrolledPast && (
        <div
          className="fixed inset-x-0 z-30 flex items-start gap-2 bg-white px-2.5 py-1.5 shadow-md [html[data-question-pinned]_&]:shadow-none md:p-0 md:shadow-none print:hidden"
          data-testid="search-sticky-bar"
          data-sticky-search
          style={{ top: barTop }}
        >
          <button
            type="button"
            aria-label={
              searchTerm
                ? t('search.edit_your_search', 'Edit your search: {{term}}', {
                    term: searchTerm,
                    interpolation: { escapeValue: false },
                  })
                : t('search.search_again', 'Search again')
            }
            className="border-control-border md:border-control-border relative flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg border bg-white pr-9 pl-3 text-left text-base shadow-sm md:h-auto md:min-h-12 md:rounded-none md:border-0 md:border-b md:px-4 md:text-sm"
            onClick={() => {
              primeKeyboard();
              window.scrollTo({ top: 0 });
              document
                .getElementById(SEARCH_INPUT_ID)
                ?.focus({ preventScroll: true });
            }}
          >
            <Search
              className="text-primary size-4 shrink-0 max-md:hidden"
              aria-hidden="true"
            />
            <span className="truncate">
              {searchTerm || t('search.search_again', 'Search again')}
            </span>
            <span
              className="bg-primary text-primary-foreground absolute right-1.5 bottom-[7px] flex size-5 items-center justify-center rounded-full md:hidden"
              aria-hidden="true"
            >
              <ArrowUp size={SETTLED_ICON_PX} className="size-3" />
            </span>
          </button>
          {searchAside && <div className="md:hidden">{searchAside}</div>}
        </div>
      )}
      {mapSearchHost ? createPortal(searchRow, mapSearchHost) : searchRow}
      {belowSearch}
      {cardHost ? (
        createPortal(
          <div
            className="flex w-fit max-w-full flex-col items-start gap-1 rounded-lg border bg-white px-3 py-2 shadow-md"
            data-map-control=""
          >
            {placeControls}
          </div>,
          cardHost,
        )
      ) : (
        <div
          className="@container flex w-full flex-col items-start gap-3 md:max-lg:gap-1 md:max-lg:rounded-lg md:max-lg:border md:max-lg:px-3"
          data-slot="place-controls"
          data-open={
            searchOpened ||
            editingLocation ||
            locationError ||
            unknownPlaceError ||
            undefined
          }
        >
          {placeControls}
        </div>
      )}
      {columnHost && createPortal(columnPlace, columnHost)}
    </div>
  );
}
