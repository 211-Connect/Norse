'use client';

import { activeSuggestionIndex } from '@/app/(app)/features/search/v2/guide-rules';
import { ReactNode, KeyboardEvent, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useBreakpoint } from '../../hooks/use-breakpoint';
import { AutocompleteOption } from '../ui/autocomplete';
import { AutocompleteListbox } from '../ui/autocomplete/autocomplete-listbox';
import { groupAutocompleteOptions } from '../ui/autocomplete/group-options';
import { SUGGESTION_MAX_WORDS, suggestionsForTyped } from './need-suggestions';
import { useSearchBarOptions } from './search-bar';

const GROUPS_FROM_PX = 768;
const OPTIONS_PER_GROUP = 3;
const OPTIONS_PER_GROUP_EXPANDED = 6;

export function useNeedSuggestions({
  inputId,
  value,
  onChange,
  onPick,
  busy = false,
  mounted = true,
}: {
  inputId: string;
  value: string;
  onChange: (value: string) => void;
  onPick?: (option: AutocompleteOption) => void;
  busy?: boolean;
  mounted?: boolean;
}) {
  const { t } = useTranslation('common');
  const grouped = useBreakpoint(GROUPS_FROM_PX);
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  const expanded = expandedFor === value;
  const { options, isLoading, hasMore } = useSearchBarOptions(value, {
    maxWords: SUGGESTION_MAX_WORDS,
    maxPerGroup: expanded ? OPTIONS_PER_GROUP_EXPANDED : OPTIONS_PER_GROUP,
    organizationsLast: true,
  });
  const shown = useMemo(() => {
    const list = busy ? [] : suggestionsForTyped(options, value);
    return grouped
      ? list
      : list.map((option) => ({ ...option, group: undefined }));
  }, [busy, grouped, options, value]);
  const { groups, flatOptions } = useMemo(
    () => groupAutocompleteOptions(shown),
    [shown],
  );
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const dismissed = dismissedFor === value;
  if (dismissedFor !== null && !dismissed) setDismissedFor(null);
  const [active, setActive] = useState(-1);
  const listOpen = mounted && flatOptions.length > 0 && !dismissed;
  const activeIndex = activeSuggestionIndex({
    listOpen,
    active,
    count: flatOptions.length,
  });
  const listId = `${inputId}-suggestions`;
  const optionId = (index: number) => `${listId}-option-${index}`;
  const pick = (option: AutocompleteOption) => {
    setActive(-1);
    onChange(option.value);
    onPick?.(option);
  };

  const comboboxProps = {
    role: 'combobox' as const,
    'aria-expanded': listOpen,
    'aria-controls': listOpen ? listId : undefined,
    'aria-autocomplete': 'list' as const,
    'aria-activedescendant':
      activeIndex >= 0 ? optionId(activeIndex) : undefined,
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => {
      const count = listOpen ? flatOptions.length : 0;
      if (count > 0 && event.key === 'ArrowDown') {
        event.preventDefault();
        setActive((activeIndex + 1) % count);
      } else if (count > 0 && event.key === 'ArrowUp') {
        event.preventDefault();
        setActive(activeIndex <= 0 ? count - 1 : activeIndex - 1);
      } else if (event.key === 'Escape' && activeIndex >= 0) {
        event.stopPropagation();
        setActive(-1);
      } else if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        if (activeIndex >= 0) pick(flatOptions[activeIndex]);
        else event.currentTarget.form?.requestSubmit();
      }
    },
  };

  const showsList =
    mounted &&
    !dismissed &&
    (flatOptions.length > 0 || (!busy && isLoading && value.trim()));

  const list: ReactNode = (
    <>
      <p className="sr-only" role="status">
        {listOpen
          ? `${flatOptions.length} suggestions below the search box.`
          : ''}
      </p>
      {showsList && (
        <div data-testid="search-need-suggestions">
          <AutocompleteListbox
            id={listId}
            ref={null}
            groups={groups}
            activeIndex={activeIndex}
            highlightText={value}
            optionId={optionId}
            loading={isLoading}
            loadingLabel={t('autocomplete.loading')}
            className="mt-1 max-h-72"
            onListPointerDown={() => undefined}
            onListMouseLeave={() => setActive(-1)}
            onOptionMouseDown={(event, option) => {
              event.preventDefault();
              pick(option);
            }}
            onOptionMouseMove={setActive}
          />
          {hasMore && !expanded && (
            <button
              type="button"
              data-testid="search-need-suggestions-more"
              data-dismiss-keep
              className="text-primary w-full cursor-pointer px-3 py-2 text-left text-xs font-medium underline"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setExpandedFor(value)}
            >
              {t('autocomplete.show_more')}
            </button>
          )}
        </div>
      )}
    </>
  );

  return { comboboxProps, list, dismiss: () => setDismissedFor(value) };
}
