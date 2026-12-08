import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { SuggestionCombinedResponseDto } from '@/lib/api/generated/data-contracts';

import { useAppConfig } from '../use-app-config';
import { getSearchSuggestions } from '../../services/search-suggestions-service';

const EMPTY_SUGGESTIONS: SuggestionCombinedResponseDto = {
  taxonomies: [],
  organizations: [],
};

type SearchSuggestions = SuggestionCombinedResponseDto & {
  /** The normalized (trimmed, lower-cased) term these results belong to. */
  term: string;
};

/**
 * Fetches both the taxonomies and organizations autocomplete groups in one
 * request. Always returns both arrays regardless of tenant flags — callers
 * decide whether to render the organizations group (see
 * `enableOrganizationSearch` in `search-bar.tsx`). `isFetching` drives the
 * autocomplete loading indicator.
 *
 * While a new term loads, the previous term's results stay in place, and
 * `term` says which term they belong to (`null` before anything loaded), so a
 * caller can keep its other groups in step with them instead of rendering a
 * mix of two terms.
 */
export function useSearchSuggestions(searchTerm: string = '') {
  const appConfig = useAppConfig();
  const { i18n } = useTranslation();
  const query = searchTerm.trim();
  // Case only splits the cache: the server keys its cache the same way.
  const term = query.toLowerCase();

  const { data, isFetching } = useQuery({
    queryKey: ['search-suggestions', i18n.language, term],
    queryFn: async (): Promise<SearchSuggestions> => {
      if (!i18n.language || term.length === 0) {
        return { ...EMPTY_SUGGESTIONS, term };
      }

      const suggestions = await getSearchSuggestions(query, {
        locale: i18n.language,
        tenantId: appConfig.tenantId,
      });

      return { ...suggestions, term };
    },
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  });

  return {
    taxonomies: data?.taxonomies ?? EMPTY_SUGGESTIONS.taxonomies,
    organizations: data?.organizations ?? EMPTY_SUGGESTIONS.organizations,
    term: data?.term ?? null,
    isFetching,
  };
}
