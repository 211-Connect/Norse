'use client';

import { useAtomValue } from 'jotai';
import { SearchIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSearchSuggestions } from '../../hooks/api/use-search-suggestions';
import { useAppConfig } from '../../hooks/use-app-config';
import { useFlag } from '../../hooks/use-flag';
import { SEARCH_DEBOUNCE_DELAY } from '../../lib/constants';
import { organizationIdAfterText, searchTermAtom } from '../../store/search';
import { Autocomplete, AutocompleteOption } from '../ui/autocomplete';
import { useMainSearchLayoutContext } from './main-search-layout/main-search-layout-context';
import { namesContaining } from './need-suggestions';

/** Per-group cap when more than one group has options. */
const MAX_OPTIONS_PER_GROUP = 6;

interface SearchBarProps {
  focusByDefault?: boolean;
  inputId?: string;
  hideOptions?: boolean;
  onQueryInputChange?: () => void;
}

export function useSearchBarOptions(
  searchTerm: string,
  {
    maxWords,
    pickedLabel = null,
    maxPerGroup = MAX_OPTIONS_PER_GROUP,
    maxPerNamedGroup,
    organizationsLast = false,
  }: {
    maxWords?: number;
    pickedLabel?: string | null;
    maxPerGroup?: number;
    maxPerNamedGroup?: (group: string) => number;
    organizationsLast?: boolean;
  } = {},
): {
  options: AutocompleteOption[];
  isLoading: boolean;
  groupsWithMore: string[];
} {
  const appConfig = useAppConfig();
  const { t } = useTranslation('common');
  // Picking writes the option's label into the input, but it is not something
  // the user typed: fetching suggestions for it would only spin the loader for
  // a list that just closed.
  const showsPickedLabel = pickedLabel !== null && searchTerm === pickedLabel;
  // The term sent for suggestions: the input, debounced, frozen while it
  // shows a picked label.
  const [suggestionTerm, setSuggestionTerm] = useState(searchTerm);

  useEffect(() => {
    if (showsPickedLabel) {
      return;
    }

    const timeout = setTimeout(
      () => setSuggestionTerm(searchTerm),
      SEARCH_DEBOUNCE_DELAY,
    );

    return () => clearTimeout(timeout);
  }, [searchTerm, showsPickedLabel]);

  const isSentence =
    maxWords !== undefined && searchTerm.trim().split(/\s+/).length > maxWords;
  const {
    taxonomies: taxonomiesDisplay,
    organizations: organizationsDisplay,
    term: settledTerm,
    isFetching: isFetchingSuggestions,
  } = useSearchSuggestions(suggestionTerm);
  // Covers the debounce window too, not just the request itself.
  const isLoadingSuggestions =
    !isSentence &&
    !showsPickedLabel &&
    searchTerm.trim().length > 0 &&
    (searchTerm !== suggestionTerm || isFetchingSuggestions);

  const showTaxonomyBadge = useFlag('showSuggestionListTaxonomyBadge');
  const enableOrganizationSearch = useFlag('enableOrganizationSearch');
  const showOrganizationLocationBadge = useFlag(
    'showOrganizationLocationBadge',
  );
  const suggestions = appConfig.suggestions;
  const topics = appConfig.topics;

  const { options, groupsWithMore } = useMemo((): {
    options: AutocompleteOption[];
    groupsWithMore: string[];
  } => {
    const none = { options: [], groupsWithMore: [] };
    const suggestionHeaders = appConfig.search.texts?.suggestionHeaders;
    const suggestionsGroup =
      suggestionHeaders?.suggestions || t('search.suggestions');
    const categoriesGroup =
      suggestionHeaders?.categories || t('search.categories');
    const taxonomiesGroup =
      suggestionHeaders?.taxonomies || t('search.taxonomies');
    const organizationsGroup =
      suggestionHeaders?.organizations || t('search.organizations');

    if (!searchTerm.trim()) {
      return {
        options: suggestions.map((option) => ({
          Icon: SearchIcon,
          value: option.value,
          query: option.taxonomies,
          group: suggestionsGroup,
          queryType: 'taxonomy',
        })),
        groupsWithMore: [],
      };
    }

    // Every group is built for the term the API results belong to, so the
    // in-memory groups don't run ahead of the fetched ones and the list
    // changes once per term instead of shifting when the fetch lands.
    if (!settledTerm) {
      return none;
    }
    const normalizedSearchTerm = settledTerm;

    const suggestionList: AutocompleteOption[] = suggestions
      .map((option) => ({
        Icon: SearchIcon,
        value: option.value,
        query: option.taxonomies,
        group: suggestionsGroup,
        queryType: 'taxonomy',
      }))
      .filter((option) =>
        option?.value?.toLowerCase()?.includes(normalizedSearchTerm),
      );

    const topicList: AutocompleteOption[] = topics.list.flatMap((option) =>
      option.subtopics
        .filter((subtopic) =>
          subtopic.name.toLowerCase().includes(normalizedSearchTerm),
        )
        .map((subtopic) => ({
          Icon: SearchIcon,
          group: categoriesGroup,
          value: subtopic.name,
          query: subtopic.queryType === 'link' ? undefined : subtopic.query,
          queryType: subtopic.queryType || 'text',
          href: subtopic.queryType === 'link' ? subtopic.href : undefined,
          target: subtopic.queryType === 'link' ? subtopic.target : undefined,
        })),
    );

    const taxonomyList: AutocompleteOption[] = taxonomiesDisplay.map(
      (option) => ({
        group: taxonomiesGroup,
        value: option.name,
        query: option.code,
        badge: showTaxonomyBadge ? option.code : undefined,
        queryType: 'taxonomy',
      }),
    );

    const organizationList: AutocompleteOption[] = enableOrganizationSearch
      ? organizationsDisplay.map((org) => ({
          group: organizationsGroup,
          value: org.name,
          // Terminal org view: no text query — scope to the org by its stable
          // id and show all of its resources (backend match_all + org filter).
          query: '',
          organizationId: org.organization_id,
          badge:
            showOrganizationLocationBadge && org.city
              ? `${org.city}${org.state ? `, ${org.state}` : ''}`
              : undefined,
        }))
      : [];

    // Organizations first: a name is the most specific match, and as the
    // last group they ended up below the fold (ISS-2935). The v2 box puts
    // them last and keeps every group header in view instead.
    const groups: [string, AutocompleteOption[]][] = organizationsLast
      ? [
          [categoriesGroup, topicList],
          [suggestionsGroup, suggestionList],
          [taxonomiesGroup, taxonomyList],
          [organizationsGroup, organizationList],
        ]
      : [
          [organizationsGroup, organizationList],
          [categoriesGroup, topicList],
          [suggestionsGroup, suggestionList],
          [taxonomiesGroup, taxonomyList],
        ];
    const shownGroups: typeof groups = isSentence
      ? groups.map(([name, list]) => [name, namesContaining(list, searchTerm)])
      : groups;
    const atLeastTwo =
      shownGroups.filter(([, list]) => list.length).length >= 2;
    const limitOf = (name: string) => maxPerNamedGroup?.(name) ?? maxPerGroup;

    return {
      options: shownGroups.flatMap(([name, list]) =>
        atLeastTwo ? list.slice(0, limitOf(name)) : list,
      ),
      groupsWithMore: atLeastTwo
        ? shownGroups
            .filter(([name, list]) => list.length > limitOf(name))
            .map(([name]) => name)
        : [],
    };
  }, [
    maxPerGroup,
    maxPerNamedGroup,
    organizationsLast,
    suggestions,
    topics,
    taxonomiesDisplay,
    organizationsDisplay,
    enableOrganizationSearch,
    showOrganizationLocationBadge,
    appConfig.search.texts?.suggestionHeaders,
    t,
    searchTerm,
    settledTerm,
    showTaxonomyBadge,
    isSentence,
  ]);

  return {
    options,
    isLoading: isLoadingSuggestions,
    groupsWithMore,
  };
}

export function SearchBar({
  focusByDefault = false,
  inputId,
  hideOptions = false,
  onQueryInputChange,
}: SearchBarProps) {
  const appConfig = useAppConfig();
  const { t } = useTranslation('common');
  const searchTerm = useAtomValue(searchTermAtom);
  const { setSearch } = useMainSearchLayoutContext();
  const [pickedLabel, setPickedLabel] = useState<string | null>(null);
  const { options, isLoading } = useSearchBarOptions(searchTerm, {
    pickedLabel,
  });
  const isLoadingSuggestions = !hideOptions && isLoading;

  const setSearchTerm = useCallback(
    (value: string, option?: AutocompleteOption) => {
      const query = option?.query ?? '';
      const queryType = option?.queryType ?? 'text';
      const href = queryType === 'link' ? (option?.href ?? '') : '';
      const target = queryType === 'link' ? (option?.target ?? '') : '';

      // Runs after `handleInputChange` in the same batch, so this wins.
      if (option) {
        setPickedLabel(value);
      }
      setSearch((prev) => ({
        ...prev,
        query,
        queryType,
        organizationId: option
          ? (option.organizationId ?? '')
          : organizationIdAfterText(prev, value),
        href,
        target,
        searchTerm: value,
        queryLabel: value,
      }));
    },
    [setSearch],
  );

  const handleInputChange = useCallback(
    (value: string) => {
      onQueryInputChange?.();
      setPickedLabel(null);

      setSearch((prev) => ({
        ...prev,
        query: value,
        queryType: 'text',
        // Typing a fresh query clears any organization scope from a prior pick.
        organizationId: organizationIdAfterText(prev, value),
        href: '',
        target: '',
        searchTerm: value,
        queryLabel: value,
      }));
    },
    [setSearch, onQueryInputChange],
  );

  return (
    <Autocomplete
      className="search-box"
      wrapperTestId="search-field"
      readerLabel={t('search.query_input_label')}
      inputProps={{
        autoFocus: focusByDefault,
        id: inputId,
        placeholder:
          appConfig.search.texts?.queryInputPlaceholder ||
          t('search.query_placeholder'),
      }}
      defaultOpen={focusByDefault}
      Icon={SearchIcon}
      options={hideOptions ? [] : options}
      onInputChange={handleInputChange}
      onCommit={setSearchTerm}
      clearButtonLabel={t('call_to_action.remove')}
      value={searchTerm}
      loading={isLoadingSuggestions}
      positionBelowElementId="search-form-inputs"
    />
  );
}
