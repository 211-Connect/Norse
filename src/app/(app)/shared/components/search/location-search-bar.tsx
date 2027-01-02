'use client';

import { useAtomValue } from 'jotai';
import { Locate, MapPin } from 'lucide-react';
import {
  KeyboardEvent,
  MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { firstPlaceIndex, useLocations } from '../../hooks/api/use-locations';
import {
  type ClearTo,
  excludesEverywhere,
} from '@/app/(app)/features/search/v2/guide-rules';
import { useAppConfig } from '../../hooks/use-app-config';
import { useDebounce } from '../../hooks/use-debounce';
import { useSearchResources } from '../../hooks/use-search-resources';
import { LOCATION_SEARCH_DEBOUNCE_DELAY } from '../../lib/constants';
import {
  clearLocationCookies,
  setLocationCookies,
} from '../../lib/location-cookies';
import { startingDistance } from '../../lib/search-distance-preference';
import {
  EVERYWHERE_LOCATION,
  isEverywhereLocation,
} from '../../lib/search-utils';
import { cn } from '../../lib/utils';
import {
  prevSearchLocationAtom,
  searchCoordinatesAtom,
  searchLocationAtom,
  searchLocationValidationErrorAtom,
} from '../../store/search';
import { Autocomplete, FLOATING_LISTBOX_CLASSNAME } from '../ui/autocomplete';
import { useMyLocation } from './use-my-location';
import { UseMyLocationButton } from './use-my-location-button';

type BaseProps = {
  className?: string;
  focusByDefault?: boolean;
  inputId?: string;
  showIcon?: boolean;
  placeholder?: string;
  listClassName?: string;
  large?: boolean;
  anchorList?: 'form' | 'input';
  commitAfterLoad?: boolean;
  rankEverywhere?: boolean;
  excludeEverywhere?: boolean;
  onUncommitted?: (typed: string) => void;
  onCommitted?: (value: string) => void;
  commitRef?: MutableRefObject<((form?: HTMLFormElement) => void) | null>;
  /** Kept true while the field holds typed text that is not a picked place yet. */
  uncommittedRef?: MutableRefObject<boolean>;
};

// Integrated mode - uses global atoms and context
type IntegratedModeProps = BaseProps & {
  mode?: 'integrated';
  clearTo?: ClearTo;
  myLocationInList?: boolean;
};

// Standalone mode - uses local state and callbacks
type StandaloneModeProps = BaseProps & {
  mode: 'standalone';
  /** `regionId`: the picked place's Region (state, county, city, ZIP), else null. */
  onLocationChange: (
    location: string,
    coordinates: number[] | null,
    regionId: string | null,
  ) => void;
  initialValue?: string;
  clearTo?: never;
  myLocationInList?: never;
};

type LocationSearchBarProps = IntegratedModeProps | StandaloneModeProps;

export function LocationSearchBar(props: LocationSearchBarProps) {
  const {
    className,
    focusByDefault = false,
    inputId,
    showIcon = true,
    placeholder,
    large = false,
    anchorList = 'form',
    commitAfterLoad = false,
    rankEverywhere = false,
    excludeEverywhere = false,
    clearTo = 'everywhere',
    myLocationInList = false,
    onUncommitted,
    onCommitted,
    commitRef,
    uncommittedRef,
  } = props;
  const mode = props.mode || 'integrated';
  const isStandalone = mode === 'standalone';
  const keepsEmptyBox = clearTo === 'empty';

  const appConfig = useAppConfig();
  const { t } = useTranslation('common');
  // The place that stood when the user began to type an uncommitted value
  // (the debounced geocode lookup follows the typed text); null when settled.
  // Set by onInputChange, cleared by onCommit and by a place set elsewhere.
  const [typingOver, setTypingOver] = useState<string | null>(null);

  // Local state for standalone mode
  const [localSearchLocation, setLocalSearchLocation] = useState(
    isStandalone && 'initialValue' in props ? props.initialValue || '' : '',
  );
  const [localPrevSearchLocation, setLocalPrevSearchLocation] = useState('');

  useEffect(() => {
    if (!isStandalone || !('initialValue' in props)) {
      return;
    }

    const nextValue = props.initialValue || '';
    setLocalSearchLocation(nextValue);
    setLocalPrevSearchLocation(nextValue);
  }, [isStandalone, 'initialValue' in props ? props.initialValue : undefined]);

  // Global atoms for integrated mode
  const globalSearchLocation = useAtomValue(searchLocationAtom);
  const globalCoords = useAtomValue(searchCoordinatesAtom);
  const globalPrevSearchLocation = useAtomValue(prevSearchLocationAtom);

  // Select state based on mode
  const searchLocation = isStandalone
    ? localSearchLocation
    : globalSearchLocation;
  const isTyping =
    typingOver !== null && (isStandalone || typingOver === searchLocation);
  const prevSearchLocation =
    isStandalone || isTyping
      ? localPrevSearchLocation
      : globalPrevSearchLocation;
  // "Everywhere" is an option of its own, not a place: never geocode it
  // (that would suggest e.g. "Everywhere Street, Houston").
  const everywhereLabel = t('search.everywhere', 'Everywhere');
  const isEverywhere = useCallback(
    (value: string) =>
      isEverywhereLocation(value) ||
      value.trim().toLowerCase() === everywhereLabel.toLowerCase(),
    [everywhereLabel],
  );
  const rawLocationQuery = isStandalone ? searchLocation : prevSearchLocation;
  const locationQuery = isEverywhere(rawLocationQuery) ? '' : rawLocationQuery;
  const debouncedSearchLocation = useDebounce(
    locationQuery,
    LOCATION_SEARCH_DEBOUNCE_DELAY,
  );
  const {
    data: locations,
    options,
    additionalLocations,
    isFetching,
    everywhereIsFirst,
  } = useLocations(
    isTyping
      ? debouncedSearchLocation
      : isEverywhere(prevSearchLocation)
        ? ''
        : prevSearchLocation,
    excludeEverywhere ||
      excludesEverywhere({
        isStandalone,
        clearTo,
        requireLocation: appConfig?.featureFlags?.requireUserLocation === true,
      }),
    { rankEverywhere: rankEverywhere && !isStandalone },
  );

  // While actively searching and awaiting API results, suppress stale geocoded
  // suggestions so Enter/Tab can never commit a stale location. This must
  // also cover the debounce window itself, not just the network fetch: for
  // up to LOCATION_SEARCH_DEBOUNCE_DELAY after a keystroke, `options` still
  // reflects the *previous* debounced query (locationQuery hasn't reached
  // debouncedSearchLocation yet), so `isFetching` alone would stay false and
  // let a stale/irrelevant option through.
  const isPendingResults =
    isTyping && (locationQuery !== debouncedSearchLocation || isFetching);
  const displayOptions = useMemo(
    () =>
      isPendingResults
        ? options.filter((opt) =>
            additionalLocations.some((loc) => loc.address === opt.value),
          )
        : options,
    [isPendingResults, options, additionalLocations],
  );
  const validationError = useAtomValue(searchLocationValidationErrorAtom);

  // In standalone mode "Everywhere" is excluded from options (see
  // useLocations' excludeEverywhere), so the first result is already at
  // index 0. In integrated mode "Everywhere" always occupies index 0, so
  // the first real result is at index 1. Standalone mode also has no
  // meaningful "already has coordinates" state of its own to suppress
  // auto-select with, so it always defaults to index 0.
  //
  // A committed "Everywhere" is a valid value, so nothing replaces it.
  const placeIndex =
    !isTyping && isEverywhere(searchLocation)
      ? undefined
      : rankEverywhere && isTyping
        ? firstPlaceIndex(everywhereIsFirst)
        : isStandalone
          ? 0
          : globalCoords?.length === 2 && !isTyping
            ? undefined
            : rankEverywhere
              ? firstPlaceIndex(everywhereIsFirst)
              : 1;

  const { setSearch } = useSearchResources();
  const myLocation = useMyLocation();

  const findCoords = useCallback(
    (value: string) => {
      const location = locations.find(
        (loc) => loc.address.toLowerCase() === value.toLowerCase(),
      );

      if (location) return location;

      const additionalLocation = additionalLocations.find(
        (loc) => loc.address.toLowerCase() === value.toLowerCase(),
      );

      if (additionalLocation) return additionalLocation;

      return {
        type: 'invalid' as const,
        address: value,
        coordinates: [0, 0] as [number, number],
        place_type: [],
        bbox: undefined,
      };
    },
    [locations, additionalLocations],
  );

  // Called only when Autocomplete commits a value (click, Enter, Tab,
  // Escape-with-highlight, blur-autoselect) — never on raw typing.
  const handleCommit = useCallback(
    (value) => {
      if (excludeEverywhere && isEverywhere(value)) return;
      const coords = findCoords(value);

      // Only persist a location preference when we have confirmed coordinates.
      // Invalid/unrecognised values wipe the stored preference so stale data
      // is never carried forward into the next search.
      if (coords.type === 'coordinates') {
        setLocationCookies(value, coords);
      } else {
        clearLocationCookies();
      }

      setTypingOver(null);

      if (isStandalone && 'onLocationChange' in props) {
        setLocalSearchLocation(value);
        props.onLocationChange(
          value,
          coords.type === 'invalid' ? null : (coords.coordinates ?? null),
          coords.type === 'coordinates' ? (coords.region_id ?? null) : null,
        );
      } else {
        setSearch((prev) => {
          // Update coordinates only when the committed search point changed.
          const coordinates = coords.coordinates;
          // An area (state, county, city, ZIP) is searched as its shape;
          // an address or a place with no Region yet as a point and radius.
          const region =
            coords.type === 'coordinates' ? (coords.region_id ?? '') : '';
          const isNewCoords =
            coords.type === 'invalid' ||
            coordinates?.[0] !== prev.searchCoordinates?.[0] ||
            coordinates?.[1] !== prev.searchCoordinates?.[1];

          return {
            ...prev,
            ...(isNewCoords
              ? {
                  searchCoordinates:
                    coords.type === 'invalid' ? [] : (coordinates ?? []),
                }
              : {}),
            // The state holds the sentinel, not the translated label, so URL
            // writers can recognise "no location" in every locale.
            searchLocation: isEverywhere(value) ? EVERYWHERE_LOCATION : value,
            searchLocationValidationError: '',
            // Keep the selected geocode metadata with its coordinates for analytics.
            searchLocationGeocode:
              coords.type === 'coordinates' ? coords : null,
            searchRegion: region,
            // A new area starts at "Area only"; back to an address, the
            // saved radius.
            ...(region !== prev.searchRegion && {
              searchDistance: startingDistance(
                region,
                appConfig?.search?.defaultRadius,
              ),
              searchRegionDistance: '',
            }),
          };
        });
      }
      onCommitted?.(value);
    },
    [
      findCoords,
      excludeEverywhere,
      isEverywhere,
      setSearch,
      isStandalone,
      props,
      appConfig?.search?.defaultRadius,
      onCommitted,
    ],
  );

  // Called on every keystroke (Autocomplete's onInputChange) — purely a live
  // echo that feeds the debounced geocode lookup. Never touches cookies or
  // the committed searchLocation/searchCoordinates; see handleCommit for that.
  const handleInputChange = useCallback(
    (value: string) => {
      setTypingOver(searchLocation);
      setLocalPrevSearchLocation(value);

      if (isStandalone) {
        setLocalSearchLocation(value);
      } else {
        setSearch((prev) => ({
          ...prev,
          prevSearchLocation: value,
        }));
      }
    },
    [setSearch, isStandalone, searchLocation],
  );

  // Called by Autocomplete when the committed block is burst-cleared by a
  // keypress. `nextValue` is the triggering character, or '' for Backspace/Delete.
  // Unlike handleClear, this does NOT route through "Everywhere" — it leaves
  // the field open for an entirely new address search.
  const handleDecommit = useCallback(
    (nextValue: string) => {
      clearLocationCookies();
      setTypingOver(nextValue || null);
      setLocalPrevSearchLocation(nextValue);
      onUncommitted?.(nextValue);

      if (isStandalone && 'onLocationChange' in props) {
        setLocalSearchLocation(nextValue);
      } else {
        setSearch((prev) => ({
          ...prev,
          searchCoordinates: [],
          searchLocationGeocode: null,
          searchLocation: nextValue,
          prevSearchLocation: nextValue,
          searchLocationValidationError: '',
          searchRegion: '',
          ...(prev.searchRegion && {
            searchDistance: startingDistance(
              '',
              appConfig?.search?.defaultRadius,
            ),
          }),
        }));
      }
    },
    [
      isStandalone,
      props,
      setSearch,
      appConfig?.search?.defaultRadius,
      onUncommitted,
    ],
  );

  const handleClear = useCallback(() => {
    if (keepsEmptyBox) {
      handleDecommit('');
      return;
    }
    handleCommit(everywhereLabel);
    if (isStandalone) {
      setLocalPrevSearchLocation('');
    } else {
      setSearch((prev) => ({ ...prev, prevSearchLocation: '' }));
    }
  }, [
    isStandalone,
    setSearch,
    handleCommit,
    everywhereLabel,
    keepsEmptyBox,
    handleDecommit,
  ]);

  const shownText = isTyping
    ? isStandalone
      ? searchLocation
      : prevSearchLocation
    : searchLocation;
  if (uncommittedRef) {
    uncommittedRef.current = isTyping && shownText.trim().length > 0;
  }
  const myLocationRow = myLocationInList && myLocation.available;
  const rowOptions = useMemo(
    () =>
      myLocationRow
        ? [
            {
              value: t('search.use_my_location'),
              Icon: Locate,
              onPick: () => {
                setTypingOver(null);
                myLocation.getUserLocation();
              },
            },
            ...displayOptions,
          ]
        : displayOptions,
    [myLocationRow, myLocation.getUserLocation, displayOptions, t],
  );
  const everywhereIndex = displayOptions.findIndex((option) =>
    isEverywhere(option.value),
  );
  const enterIndex =
    keepsEmptyBox && !shownText.trim() && everywhereIndex >= 0
      ? everywhereIndex
      : placeIndex;
  const autoSelectIndex =
    myLocationRow && enterIndex !== undefined ? enterIndex + 1 : enterIndex;
  const anchorToInput = !isStandalone && anchorList === 'input';

  const searchAnywhereOnEmptyEnter = (event: KeyboardEvent<HTMLElement>) => {
    const input = event.target;
    if (
      !keepsEmptyBox ||
      excludeEverywhere ||
      event.key !== 'Enter' ||
      !(input instanceof HTMLInputElement) ||
      input.value.trim() ||
      input.hasAttribute('aria-activedescendant')
    ) {
      return;
    }
    event.preventDefault();
    handleCommit(everywhereLabel);
  };

  return (
    <div
      className={cn(
        'location-box flex flex-col',
        isStandalone ? 'gap-2' : 'gap-4',
      )}
      onKeyDownCapture={searchAnywhereOnEmptyEnter}
    >
      <Autocomplete
        className={cn(
          className,
          !isStandalone && 'search-box',
          large && '[&_.lucide-map-pin]:top-5',
        )}
        wrapperTestId="location-field"
        readerLabel={t('search.location_input_label')}
        inputProps={{
          autoFocus: focusByDefault,
          id: inputId,
          className: cn(
            isStandalone &&
              (showIcon
                ? 'h-9 rounded-md px-3 pl-9 py-1 text-sm shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                : 'h-9 rounded-md px-3 py-1 text-sm shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'),
            appConfig.featureFlags.enableV2Api && 'max-md:text-base',
            large && 'h-14 text-lg',
            large && 'max-md:text-lg',
            validationError ? '!border-red-500' : undefined,
          ),
          placeholder:
            placeholder ??
            appConfig.search.texts?.locationInputPlaceholder ??
            t('search.location_placeholder'),
        }}
        defaultOpen={focusByDefault}
        options={rowOptions}
        Icon={showIcon ? MapPin : () => null}
        onInputChange={handleInputChange}
        onCommit={handleCommit}
        onClear={handleClear}
        blockMode
        onDecommit={handleDecommit}
        onEscape={handleClear}
        value={
          isEverywhereLocation(searchLocation)
            ? everywhereLabel
            : searchLocation
        }
        clearButtonLabel={t('call_to_action.remove')}
        clearButtonTooltip={!keepsEmptyBox}
        autoSelectIndex={autoSelectIndex}
        autoSelectOnBlurIndex={autoSelectIndex}
        skipBlurPickWhenEmpty={keepsEmptyBox}
        loading={isPendingResults}
        // Standalone fields live in dialogs, where the list floats over the
        // dialog's other content.
        listboxClassName={cn(
          isStandalone ? FLOATING_LISTBOX_CLASSNAME : undefined,
          props.listClassName,
        )}
        positionBelowElementId={
          isStandalone || anchorToInput ? undefined : 'search-form-inputs'
        }
        placement={anchorToInput ? 'below' : 'auto'}
        waitForOptions={commitAfterLoad}
        valueCommitted={
          !isStandalone &&
          !isTyping &&
          Boolean(searchLocation) &&
          globalCoords?.length === 2
        }
        commitRef={commitRef}
      />
      {validationError && (
        <p className="min-h-4 px-3 text-xs text-red-500">{validationError}</p>
      )}
      {!isStandalone && !myLocationInList && (
        <div>
          <UseMyLocationButton />
        </div>
      )}
    </div>
  );
}
