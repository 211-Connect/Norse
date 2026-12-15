'use client';

import { primeKeyboard } from '@/app/(app)/shared/lib/prime-keyboard';
import { useAtomValue } from 'jotai';
import { ArrowUp, SearchIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import {
  MutableRefObject,
  ReactNode,
  Ref,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '../../../hooks/use-app-config';
import { SEARCH_DIALOG_ID } from '../../../lib/constants';
import { cn } from '../../../lib/utils';
import { searchLocationAtom, searchTermAtom } from '../../../store/search';
import { Button } from '../../ui/button';
import {
  AddMyLocationButton,
  AddMyLocationButtonProps,
} from '../add-my-location-button';
import { focusProxyInput } from '../../../lib/focus-proxy';
import { SearchDialog, type SearchDialogProps } from '../search-dialog';
import { MainSearchLayoutContextProvider } from './main-search-layout-context';
import type { SearchIntent } from '@/app/(app)/features/search/intent';
import type { LegacyAiClarifyState } from '@/app/(app)/features/search/intent';

export const v2Loaders = {
  guide: () => import('../search-guide').then((m) => m.SearchGuide),
  inlineBox: () =>
    import('../search-inline-box').then((m) => m.SearchInlineBox),
};

const SearchGuide = dynamic(() => v2Loaders.guide(), { ssr: false });
const SearchInlineBox = dynamic(() => v2Loaders.inlineBox());

interface MainSearchLayoutProps {
  addMyLocationButtonVariant?: AddMyLocationButtonProps['variant'];
  belowSearch?: ReactNode;
  className?: string;
  inlineSearch?: boolean;
  locationAside?: ReactNode;
  searchAside?: ReactNode;
  searchFocusAside?: ReactNode;
  legacyAiClarifyState?: LegacyAiClarifyState;
  onLegacyAiClarifyAction?: () => void;
  searchTriggerRef?: Ref<HTMLButtonElement>;
  /** The search page's intent, for the dialog's resolver. */
  searchIntent?: SearchIntent;
}

export function MainSearchLayout({
  addMyLocationButtonVariant,
  belowSearch,
  className = '',
  inlineSearch = false,
  locationAside,
  searchAside,
  searchFocusAside,
  legacyAiClarifyState,
  onLegacyAiClarifyAction,
  searchTriggerRef: externalSearchTriggerRef,
  searchIntent,
}: MainSearchLayoutProps) {
  const appConfig = useAppConfig();
  const v2 = appConfig.featureFlags.enableV2Api;
  const { t } = useTranslation();

  const searchLocation = useAtomValue(searchLocationAtom);
  const searchTerm = useAtomValue(searchTermAtom);

  const [dialogOpened, setDialogOpened] = useState(
    Boolean(legacyAiClarifyState?.autoOpenDialog),
  );
  const [focusByDefault, setFocusByDefault] =
    useState<SearchDialogProps['focusByDefault']>('search');
  const searchTriggerRef = useRef<HTMLButtonElement | null>(null);
  const addMyLocationButtonRef = useRef<HTMLButtonElement | null>(null);

  const setSearchTriggerRef = useCallback(
    (element: HTMLButtonElement | null) => {
      searchTriggerRef.current = element;

      if (!externalSearchTriggerRef) {
        return;
      }

      if (typeof externalSearchTriggerRef === 'function') {
        externalSearchTriggerRef(element);
        return;
      }

      (
        externalSearchTriggerRef as MutableRefObject<HTMLButtonElement | null>
      ).current = element;
    },
    [externalSearchTriggerRef],
  );

  const openSearchDialog = useCallback(
    (location: SearchDialogProps['focusByDefault']) => {
      if (v2) focusProxyInput();
      setFocusByDefault(location);
      setDialogOpened(true);
    },
    [v2],
  );

  const searchTriggerText = useMemo(() => {
    if (searchTerm.trim().length > 0) {
      return searchTerm;
    }

    return (
      appConfig.search.texts?.queryInputPlaceholder ||
      t('search.query_placeholder', { ns: 'common' })
    );
  }, [appConfig.search.texts?.queryInputPlaceholder, searchTerm, t]);

  if (v2 && inlineSearch) {
    return (
      <MainSearchLayoutContextProvider>
        <SearchInlineBox
          belowSearch={belowSearch}
          locationAside={locationAside}
          searchAside={searchAside}
          searchFocusAside={searchFocusAside}
          className={className}
        />
      </MainSearchLayoutContextProvider>
    );
  }

  return (
    <MainSearchLayoutContextProvider>
      <div className="flex w-full flex-col items-start gap-2">
        <div className={cn('relative w-full', className)}>
          <Button
            ref={setSearchTriggerRef}
            type="button"
            variant="outline"
            aria-controls={SEARCH_DIALOG_ID}
            aria-haspopup="dialog"
            aria-label={t('search.open_search_dialog', { ns: 'common' })}
            data-testid="search-trigger"
            onClick={() => {
              primeKeyboard();
              openSearchDialog('search');
            }}
            className={cn(
              'search-box flex h-auto w-full justify-start rounded-lg border-[#00000080] bg-white text-left font-normal shadow-sm hover:bg-white',
              v2
                ? 'min-h-16 items-start py-3 pr-14 pl-4 text-base'
                : 'min-h-10 py-2 pr-3 pl-[2.7rem] text-xs',
            )}
          >
            <span
              className={cn(
                'block break-words whitespace-normal',
                searchTerm.trim().length > 0
                  ? 'text-foreground'
                  : 'text-muted-foreground',
              )}
            >
              {searchTriggerText}
            </span>
          </Button>
          {v2 ? (
            <span
              className="bg-primary text-primary-foreground pointer-events-none absolute right-3 bottom-3 flex size-9 items-center justify-center rounded-lg"
              aria-hidden="true"
            >
              <ArrowUp className="size-5" />
            </span>
          ) : (
            <SearchIcon
              className="text-primary pointer-events-none absolute top-2 left-4 size-6"
              aria-hidden="true"
            />
          )}
        </div>
        {belowSearch}
        {!v2 && (
          <AddMyLocationButton
            buttonRef={addMyLocationButtonRef}
            variant={addMyLocationButtonVariant}
            location={searchLocation}
            onClick={() => openSearchDialog('location')}
          />
        )}
      </div>
      {!v2 && (
        <SearchDialog
          focusByDefault={focusByDefault}
          onLegacyAiClarifyAction={onLegacyAiClarifyAction}
          intent={searchIntent}
          open={dialogOpened}
          setOpen={setDialogOpened}
          restoreFocusElement={
            focusByDefault === 'location'
              ? addMyLocationButtonRef.current
              : searchTriggerRef.current
          }
        />
      )}
      {v2 && dialogOpened && (
        <SearchGuide
          focusByDefault={focusByDefault}
          setOpen={setDialogOpened}
          restoreFocusElement={
            focusByDefault === 'location'
              ? addMyLocationButtonRef.current
              : searchTriggerRef.current
          }
        />
      )}
    </MainSearchLayoutContextProvider>
  );
}
