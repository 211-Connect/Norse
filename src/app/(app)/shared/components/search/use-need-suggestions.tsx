'use client';

import {
  CSSProperties,
  ReactNode,
  KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { useBreakpoint } from '../../hooks/use-breakpoint';
import { AutocompleteOption } from '../ui/autocomplete';
import { AutocompleteListbox } from '../ui/autocomplete/autocomplete-listbox';
import { groupAutocompleteOptions } from '../ui/autocomplete/group-options';
import { highlightedIndex } from '../ui/autocomplete/highlighted-index';
import {
  belowListMaxHeight,
  LIST_EDGE_RESERVE_PX,
} from '../ui/autocomplete/placement';
import { IndexedAutocompleteOption } from '../ui/autocomplete/types';
import { SUGGESTION_MAX_WORDS, suggestionsForTyped } from './need-suggestions';
import { useSearchBarOptions } from './search-bar';

const GROUPS_FROM_PX = 768;
const NO_GROUPS: string[] = [];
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
  const [expandedFor, setExpandedFor] = useState<{
    value: string;
    groups: string[];
  } | null>(null);
  const expandedGroups =
    expandedFor?.value === value ? expandedFor.groups : NO_GROUPS;
  const maxPerNamedGroup = useCallback(
    (group: string) =>
      expandedGroups.includes(group)
        ? OPTIONS_PER_GROUP_EXPANDED
        : OPTIONS_PER_GROUP,
    [expandedGroups],
  );
  const {
    options,
    isLoading,
    groupsWithMore: unexpandedMore,
  } = useSearchBarOptions(value, {
    maxWords: SUGGESTION_MAX_WORDS,
    maxPerNamedGroup,
    organizationsLast: true,
  });
  const groupsWithMore = useMemo(
    () => unexpandedMore.filter((group) => !expandedGroups.includes(group)),
    [unexpandedMore, expandedGroups],
  );
  const moreLabel = t('autocomplete.show_more');
  const shown = useMemo(() => {
    const list = busy ? [] : suggestionsForTyped(options, value);
    if (!list.length) return list;
    const moreRow = (group?: string): AutocompleteOption => ({
      value: moreLabel,
      group,
      showMore: true,
    });
    if (!grouped) {
      const flat = list.map((option) => ({ ...option, group: undefined }));
      return groupsWithMore.length ? [...flat, moreRow()] : flat;
    }
    return list.flatMap((option, index) => {
      const endsGroup = list[index + 1]?.group !== option.group;
      return endsGroup && option.group && groupsWithMore.includes(option.group)
        ? [option, moreRow(option.group)]
        : [option];
    });
  }, [busy, grouped, groupsWithMore, moreLabel, options, value]);
  const { groups, flatOptions } = useMemo(
    () => groupAutocompleteOptions(shown),
    [shown],
  );
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const dismissed = dismissedFor === value;
  if (dismissedFor !== null && !dismissed) setDismissedFor(null);
  const [highlight, setHighlight] = useState<{
    value: string;
    option: IndexedAutocompleteOption;
  } | null>(null);
  const listOpen = mounted && flatOptions.length > 0 && !dismissed;
  const activeIndex =
    listOpen && highlight?.value === value
      ? highlightedIndex(flatOptions, highlight.option)
      : -1;
  const setActive = (index: number) =>
    setHighlight(
      flatOptions[index] ? { value, option: flatOptions[index] } : null,
    );
  const listId = `${inputId}-suggestions`;
  const optionId = (index: number) => `${listId}-option-${index}`;
  const pick = (option: AutocompleteOption) => {
    if (option.showMore) {
      setExpandedFor({
        value,
        groups: [
          ...new Set([
            ...expandedGroups,
            ...(option.group ? [option.group] : groupsWithMore),
          ]),
        ],
      });
      return;
    }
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

  const [listBox, setListBox] = useState<HTMLDivElement | null>(null);
  const [listMaxHeight, setListMaxHeight] = useState<number>();
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!listBox || !viewport) return;
    const measure = () =>
      setListMaxHeight(
        belowListMaxHeight(
          viewport.height,
          listBox.getBoundingClientRect().top,
          LIST_EDGE_RESERVE_PX,
          Number.POSITIVE_INFINITY,
        ),
      );
    measure();
    viewport.addEventListener('resize', measure);
    return () => viewport.removeEventListener('resize', measure);
  }, [listBox]);

  const list: ReactNode = (
    <>
      <p className="sr-only" role="status">
        {listOpen
          ? `${flatOptions.filter((option) => !option.showMore).length} suggestions below the search box.`
          : ''}
      </p>
      {showsList && (
        <div
          ref={setListBox}
          style={
            listMaxHeight
              ? ({ '--list-room': `${listMaxHeight}px` } as CSSProperties)
              : undefined
          }
          data-testid="search-need-suggestions"
        >
          <AutocompleteListbox
            id={listId}
            ref={null}
            groups={groups}
            activeIndex={activeIndex}
            highlightText={value}
            optionId={optionId}
            loading={isLoading}
            loadingLabel={t('autocomplete.loading')}
            className="mt-1 max-h-[var(--list-room,18rem)]"
            compact
            onListPointerDown={() => undefined}
            onListMouseLeave={() => setActive(-1)}
            onOptionMouseDown={(event, option) => {
              event.preventDefault();
              pick(option);
            }}
            onOptionMouseMove={setActive}
          />
        </div>
      )}
    </>
  );

  return { comboboxProps, list, dismiss: () => setDismissedFor(value) };
}
