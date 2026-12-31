'use client';

import { primeKeyboard } from '@/app/(app)/shared/lib/prime-keyboard';
import { useAtomValue } from 'jotai';
import { Pencil } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { MainSearchLayoutContextProvider } from '@/app/(app)/shared/components/search/main-search-layout/main-search-layout-context';
import { NeedBox } from '@/app/(app)/shared/components/search/need-box';
import { useEarlySearch } from '@/app/(app)/shared/components/search/use-early-search';
import { needBoxTexts } from '@/app/(app)/shared/components/search/need-texts';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useFlag } from '@/app/(app)/shared/hooks/use-flag';
import {
  GuideSkeleton,
  GuideShell,
  SearchGuideFromUrl,
} from '@/app/(app)/shared/components/search/search-guide';
import { SEARCH_INPUT_ID } from '@/app/(app)/shared/lib/constants';
import {
  searchCoordinatesAtom,
  searchLocationAtom,
  searchRegionAtom,
} from '@/app/(app)/shared/store/search';
import type { AutocompleteOption } from '@/app/(app)/shared/components/ui/autocomplete/types';

import {
  blocksResultsWithoutLocation,
  hasSavedLocation,
} from '../v2/guide-rules';
import {
  CLEAR_LOCATION_CHANGES,
  EMPTY_QUERY_CHANGES,
  suggestionPickChanges,
  type PlaceBeforeChange,
} from '../v2/landing';
import { newSearchChanges } from '../v2/search-params-table';
import { useTrackV2Search } from '../v2/use-track-v2-search';
import { useV2Navigate, useV2Prefetch, useV2Url } from '../v2/use-v2-search';
import { EmergencyLine } from './emergency-line';
import { LandingLocation } from './landing-location';

export function SearchLanding() {
  const { t } = useTranslation('common');
  const { query, params } = useV2Url();
  const needTexts = needBoxTexts(useAppConfig().search.texts);
  const { write, toResults, isPending: isWriting } = useV2Navigate();
  const prefetch = useV2Prefetch();
  const track = useTrackV2Search();
  const requireLocation = useFlag('requireUserLocation');
  const searchLocation = useAtomValue(searchLocationAtom);
  const searchCoordinates = useAtomValue(searchCoordinatesAtom);
  const searchRegion = useAtomValue(searchRegionAtom);
  const [loading, setLoading] = useState(false);
  const isPending = isWriting || loading;
  const [text, setText] = useState(query);
  const [editing, setEditing] = useState(false);
  const [replacedPlace, setReplacedPlace] = useState<PlaceBeforeChange | null>(
    null,
  );
  const router = useRouter();
  const compact = Boolean(query) && !editing;

  useEffect(() => {
    if (editing) document.getElementById(SEARCH_INPUT_ID)?.focus();
  }, [editing]);

  useEffect(() => setText(query), [query]);
  const formRef = useRef<HTMLFormElement>(null);
  useEarlySearch({
    value: text,
    restore: setText,
    submit: () => formRef.current?.requestSubmit(),
  });

  const closeEdit = () => {
    setEditing(false);
    setTimeout(() => document.getElementById('landing-edit')?.focus(), 0);
  };

  const editSearch = () => {
    primeKeyboard();
    setEditing(true);
  };

  const typedQueryChanges = (next: string) => {
    void track({ query: next });
    return newSearchChanges(params, { query: next });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next = text.trim();
    if (!next) {
      const hasLocation = hasSavedLocation({
        requireLocation,
        urlLocation: params.get('location'),
        urlCoords: params.get('coords'),
        searchLocation,
        searchCoordinates,
        searchRegion,
      });
      if (blocksResultsWithoutLocation({ requireLocation, hasLocation })) {
        return write({ ...EMPTY_QUERY_CHANGES, refine: '1' });
      }
      return toResults(EMPTY_QUERY_CHANGES);
    }
    if (next === query) return closeEdit();
    const changes = { ...typedQueryChanges(next), refine: '1' };
    setLoading(true);
    await prefetch(changes);
    setLoading(false);
    setEditing(false);
    write(changes);
  };

  const searchEverywhere = () => {
    const next = text.trim();
    if (!next) return write(CLEAR_LOCATION_CHANGES);
    toResults({
      ...CLEAR_LOCATION_CHANGES,
      ...(next !== query && typedQueryChanges(next)),
    });
  };

  const pick = (option: AutocompleteOption) => {
    void track({ query: option.value, queryType: option.queryType });
    const changes = suggestionPickChanges(option, params);
    const hasLocation = hasSavedLocation({
      requireLocation,
      urlLocation: params.get('location'),
      urlCoords: params.get('coords'),
      searchLocation,
      searchCoordinates,
      searchRegion,
    });
    if (blocksResultsWithoutLocation({ requireLocation, hasLocation })) {
      return write({ ...changes, refine: '1' });
    }
    toResults(changes);
  };

  const onEscape = () => {
    if (!(query && editing)) return false;
    setText(query);
    closeEdit();
    return true;
  };

  return (
    <MainSearchLayoutContextProvider>
      <GuideShell
        dataStep="landing"
        focusId={query ? undefined : SEARCH_INPUT_ID}
        onClose={() => {
          router.push('/');
          focusWhenReady('/', '[data-testid="search-trigger"]');
        }}
        onEscape={onEscape}
        innerScroll
      >
        <div
          className="flex min-h-0 flex-1 flex-col gap-4"
          data-testid="landing-popup"
        >
          <div className="relative z-20 shrink-0" data-testid="landing-header">
            <EmergencyLine />
            {compact && (
              <button
                type="button"
                id="landing-edit"
                aria-label={t(
                  'search.edit_your_search',
                  'Edit your search: {{term}}',
                  {
                    term: query,
                    interpolation: { escapeValue: false },
                  },
                )}
                onClick={editSearch}
                className="border-control-border flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-lg border bg-white pl-4 text-left shadow-sm"
                data-testid="landing-compact"
              >
                <span className="min-w-0 flex-1 truncate py-3 text-base">
                  {query}
                </span>
                <span
                  className="text-primary flex min-h-11 items-center gap-1 px-3 text-sm font-semibold"
                  data-testid="landing-edit"
                  aria-hidden="true"
                >
                  <Pencil className="size-4" />
                  {t('search.edit_word', 'Edit')}
                </span>
              </button>
            )}
            <div className="flex flex-col">
              <form
                ref={formRef}
                className="contents"
                hidden={compact}
                onSubmit={submit}
                aria-busy={isPending}
                data-testid="landing-form"
              >
                <label
                  htmlFor={SEARCH_INPUT_ID}
                  className="mb-2 text-2xl font-semibold"
                >
                  {needTexts.title}
                </label>
                <NeedBox
                  inputId={SEARCH_INPUT_ID}
                  value={text}
                  rows={3}
                  autoFocus={!query}
                  disabled={isPending}
                  busy={isPending}
                  placeholder={needTexts.placeholder}
                  onChange={(value) => {
                    setText(value);
                  }}
                  onPick={pick}
                  testId="landing-input"
                  listClassName="order-last"
                  submitTestId="landing-submit"
                  holdsEarlySearch
                />
              </form>
              <LandingLocation
                onEverywhere={searchEverywhere}
                onReplacing={setReplacedPlace}
              />
            </div>
          </div>
          {query && !editing ? (
            <SearchGuideFromUrl
              placement="page"
              replacedPlace={replacedPlace}
            />
          ) : (
            <>
              <p className="text-muted-foreground text-sm" role="status">
                {isPending && t('search.looking_at_search')}
              </p>
              {isPending && <GuideSkeleton grid />}
            </>
          )}
        </div>
      </GuideShell>
    </MainSearchLayoutContextProvider>
  );
}

function focusWhenReady(path: string, selector: string, triesLeft = 30) {
  const el =
    new URL(document.URL).pathname === path
      ? document.querySelector<HTMLElement>(selector)
      : null;
  if (el) {
    el.focus();
    return;
  }
  if (triesLeft > 0) {
    setTimeout(() => focusWhenReady(path, selector, triesLeft - 1), 100);
  }
}
