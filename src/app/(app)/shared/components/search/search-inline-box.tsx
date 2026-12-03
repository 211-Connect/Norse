'use client';

import { primeKeyboard } from '@/app/(app)/shared/lib/prime-keyboard';
import { useAtomValue, useSetAtom } from 'jotai';
import { ArrowUp, Loader2, MapPin, Search } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { ReactNode, useEffect, useRef, useState, useTransition } from 'react';

import { searchClearedAtom } from '@/app/(app)/features/search/components/search-follow-up';
import { useNavigateAiSearch } from '@/app/(app)/features/search/hooks';
import { commitsLocation } from '@/app/(app)/features/search/v2/landing';
import {
  blocksResultsWithoutLocation,
  canSubmitSearch,
  hasSavedLocation,
} from '@/app/(app)/features/search/v2/guide-rules';
import { useMirrorNavigating } from '@/app/(app)/features/search/v2/use-v2-search';
import { V2_MAX_QUERY_LENGTH } from '@/app/(app)/features/search/v2/query-length';
import { buildSearchLocationPayload } from '@/app/(app)/shared/lib/search-location-meta';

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
} from '../../lib/constants';
import { cn } from '../../lib/utils';
import {
  searchCoordinatesAtom,
  searchLocationAtom,
  searchRegionAtom,
  searchTermAtom,
  userCoordinatesAtom,
} from '../../store/search';
import { LocationSearchBar } from './location-search-bar';
import { needBoxTexts } from './need-texts';
import { QueryLengthNote } from './query-length-note';
import { useMainSearchLayoutContext } from './main-search-layout/main-search-layout-context';

const STICKY_BAR_HEIGHT_PX = 48;

export function SearchInlineBox({
  belowSearch,
  className,
}: {
  belowSearch?: ReactNode;
  className?: string;
}) {
  const appConfig = useAppConfig();
  const { setSearch } = useMainSearchLayoutContext();
  const searchTerm = useAtomValue(searchTermAtom);
  const searchLocation = useAtomValue(searchLocationAtom);
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const params = useSearchParams();
  const requireLocation = useFlag('requireUserLocation');
  const [locationError, setLocationError] = useState(false);
  const userCoordinates = useAtomValue(userCoordinatesAtom);
  const [isPending, startTransition] = useTransition();
  useMirrorNavigating(isPending);
  const [isBusy, setIsBusy] = useState(false);
  const [editingLocation, setEditingLocation] = useState(false);
  const [emptyError, setEmptyError] = useState(false);
  const locationButtonRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigateAiSearch({ startTransition });
  const locationRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [scrolledPast, setScrolledPast] = useState(false);
  useEffect(() => {
    if (!formRef.current) return;
    const observer = new IntersectionObserver(([entry]) =>
      setScrolledPast(entry.boundingClientRect.bottom < 0),
    );
    observer.observe(formRef.current);
    return () => observer.disconnect();
  }, []);
  const [headerOverlap, setHeaderOverlap] = useState(0);
  useEffect(() => {
    const header = document.getElementById(HEADER_ID);
    if (!header) return;
    const measure = () =>
      setHeaderOverlap(
        getComputedStyle(header).position === 'static'
          ? 0
          : header.getBoundingClientRect().height,
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [scrolledPast]);
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty(
      '--results-sticky-top',
      `${headerOverlap + (scrolledPast ? STICKY_BAR_HEIGHT_PX : 0)}px`,
    );
    return () => {
      style.removeProperty('--results-sticky-top');
    };
  }, [headerOverlap, scrolledPast]);
  useEffect(() => {
    const { style } = document.documentElement;
    style.scrollPaddingTop = scrolledPast ? '7rem' : '';
    style.scrollPaddingBottom = '5rem';
    return () => {
      style.scrollPaddingTop = '';
      style.scrollPaddingBottom = '';
    };
  }, [scrolledPast]);
  const closeLocation = () => {
    setEditingLocation(false);
    requestAnimationFrame(() => locationButtonRef.current?.focus());
  };
  const openLocation = () => {
    setEditingLocation(true);
    requestAnimationFrame(() =>
      document.getElementById(LOCATION_INPUT_ID)?.focus(),
    );
  };
  useOnPointerDownOutside(locationRef, () => setEditingLocation(false), {
    active: editingLocation,
    events: POINTER_OR_SCROLL_EVENTS,
    keepSelector: '[data-dismiss-keep]',
  });

  const setCleared = useSetAtom(searchClearedAtom);

  const onChange = (value: string) => {
    if (!value.trim()) setCleared(true);
    setEmptyError(false);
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

  const submitted = useRef(false);
  const urlQuery = params?.get('query') ?? null;
  useEffect(() => {
    submitted.current = false;
  }, [urlQuery]);

  const submit = async () => {
    const query = searchTerm.trim();
    if (!query) return setEmptyError(true);
    if (!canSubmitSearch({ alreadySubmitted: submitted.current, isBusy })) {
      return;
    }
    const hasLocation = hasSavedLocation({
      urlLocation: params?.get('location') ?? null,
      urlCoords: params?.get('coords') ?? null,
      searchLocation,
      searchCoordinates,
      searchRegion,
    });
    if (blocksResultsWithoutLocation({ requireLocation, hasLocation })) {
      setLocationError(true);
      return openLocation();
    }
    setLocationError(false);
    submitted.current = true;
    setIsBusy(true);
    setCleared(false);
    navigate({
      locationPayload: buildSearchLocationPayload(
        searchCoordinates,
        userCoordinates,
        appConfig.tenantId,
      ),
    });
    setIsBusy(false);
  };

  const lastLocation = useRef(searchLocation);
  useEffect(() => {
    if (lastLocation.current === searchLocation) return;
    lastLocation.current = searchLocation;
    if (
      editingLocation &&
      commitsLocation(searchLocation, searchCoordinates, searchRegion)
    ) {
      closeLocation();
      void submit();
    }
  }, [searchLocation]);

  return (
    <div className="flex w-full flex-col items-start gap-3">
      {scrolledPast && (
        <button
          type="button"
          aria-label={
            searchTerm ? `Edit your search: ${searchTerm}` : 'Search again'
          }
          style={{ top: headerOverlap }}
          className="border-control-border fixed inset-x-0 z-30 flex h-12 cursor-pointer items-center gap-2 border-b bg-white px-4 text-left text-sm shadow-sm print:hidden"
          data-testid="search-sticky-bar"
          onClick={() => {
            primeKeyboard();
            window.scrollTo({ top: 0 });
            document
              .getElementById(SEARCH_INPUT_ID)
              ?.focus({ preventScroll: true });
          }}
        >
          <Search className="text-primary size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{searchTerm || 'Search again'}</span>
        </button>
      )}
      <form
        ref={formRef}
        className={cn('relative w-full', className)}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label htmlFor={SEARCH_INPUT_ID} className="sr-only">
          {needBoxTexts(appConfig.search.texts).title}
        </label>
        <textarea
          id={SEARCH_INPUT_ID}
          rows={1}
          value={searchTerm}
          maxLength={V2_MAX_QUERY_LENGTH}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          style={{ fieldSizing: 'content' } as React.CSSProperties}
          className="border-control-border focus-visible:ring-primary focus:border-primary block max-h-40 min-h-14 w-full resize-none rounded-lg border bg-white py-3 pr-14 pl-4 text-base shadow-sm outline-none focus:outline-none focus-visible:ring-2 focus-visible:outline-none md:min-h-16"
          data-testid="search-inline-input"
        />
        <button
          type="submit"
          aria-label="Search"
          aria-busy={isBusy || isPending}
          disabled={isBusy || isPending}
          className="bg-primary text-primary-foreground absolute right-2.5 bottom-2.5 flex size-9 cursor-pointer items-center justify-center rounded-lg after:absolute after:-inset-1 after:content-[''] disabled:opacity-60 md:right-3 md:bottom-3"
        >
          {isBusy || isPending ? (
            <Loader2
              className="size-5 motion-safe:animate-spin"
              aria-hidden="true"
              data-testid="search-inline-spinner"
            />
          ) : (
            <ArrowUp className="size-5" aria-hidden="true" />
          )}
        </button>
      </form>
      <QueryLengthNote value={searchTerm} />
      {emptyError && (
        <p role="alert" className="text-red-700 text-sm font-semibold">
          Tell us what you need help with first.
        </p>
      )}
      {locationError && (
        <p role="alert" className="text-red-700 text-sm font-semibold">
          Add your location to continue. We can only show services where you
          are.
        </p>
      )}
      {belowSearch}
      {editingLocation ? (
        <div
          className="w-full"
          ref={locationRef}
          onKeyDownCapture={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            closeLocation();
          }}
        >
          <LocationSearchBar
            inputId={LOCATION_INPUT_ID}
            className="w-full"
            anchorList="input"
          />
        </div>
      ) : (
        <button
          ref={locationButtonRef}
          type="button"
          aria-label={
            searchLocation
              ? `Change location, now ${searchLocation}`
              : 'Add your location'
          }
          className="text-primary relative flex cursor-pointer items-center gap-1.5 text-sm font-medium after:absolute after:inset-x-0 after:-inset-y-3 after:content-['']"
          onClick={openLocation}
        >
          <MapPin className="size-4" aria-hidden="true" />
          {searchLocation || 'Add your location'}
        </button>
      )}
    </div>
  );
}
