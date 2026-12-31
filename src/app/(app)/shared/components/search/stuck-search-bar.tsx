'use client';

import { ArrowUp, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { SEARCH_INPUT_ID } from '../../lib/constants';
import { primeKeyboard } from '../../lib/prime-keyboard';

const ICON_PX = 12;

export function StuckSearchBar({
  top,
  searchTerm,
  aside,
}: {
  top: number;
  searchTerm: string;
  aside?: ReactNode;
}) {
  const { t } = useTranslation('common');

  const backToSearchField = () => {
    primeKeyboard();
    window.scrollTo({ top: 0 });
    document.getElementById(SEARCH_INPUT_ID)?.focus({ preventScroll: true });
  };

  return (
    <div
      className="fixed inset-x-0 z-30 flex items-start gap-2 bg-white px-2.5 py-1.5 shadow-md [html[data-question-pinned]_&]:shadow-none md:p-0 md:shadow-none print:hidden"
      data-testid="search-sticky-bar"
      data-sticky-search
      style={{ top }}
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
        onClick={backToSearchField}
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
          <ArrowUp size={ICON_PX} className="size-3" />
        </span>
      </button>
      {aside && <div className="md:hidden">{aside}</div>}
    </div>
  );
}
