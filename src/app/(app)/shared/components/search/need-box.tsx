'use client';

import { ArrowUp, Loader2 } from 'lucide-react';
import { ReactNode } from 'react';

import { V2_MAX_QUERY_LENGTH } from '@/app/(app)/features/search/v2/query-length';

import { EARLY_SEARCH_ATTRIBUTE } from '../../lib/early-search';
import { cn } from '../../lib/utils';
import { AutocompleteOption } from '../ui/autocomplete';
import { QueryLengthNote } from './query-length-note';
import { useNeedSuggestions } from './use-need-suggestions';

export function NeedBox({
  inputId,
  value,
  onChange,
  rows = 4,
  placeholder,
  autoFocus = false,
  disabled = false,
  busy = false,
  describedBy,
  inputClassName,
  buttonClassName,
  testId,
  submitTestId,
  listClassName,
  onPick,
  holdsEarlySearch = false,
}: {
  inputId: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder: string;
  autoFocus?: boolean;
  disabled?: boolean;
  busy?: boolean;
  describedBy?: string;
  inputClassName?: string;
  buttonClassName?: string;
  testId?: string;
  submitTestId?: string;
  listClassName?: string;
  onPick?: (option: AutocompleteOption) => void;
  holdsEarlySearch?: boolean;
}): ReactNode {
  const { comboboxProps, list } = useNeedSuggestions({
    inputId,
    value,
    onChange,
    onPick,
    busy,
  });

  return (
    <>
      <div className="relative">
        <textarea
          id={inputId}
          autoFocus={autoFocus}
          rows={rows}
          value={value}
          maxLength={V2_MAX_QUERY_LENGTH}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          {...comboboxProps}
          placeholder={placeholder}
          className={cn(
            'border-control-border focus-visible:ring-primary focus:border-primary block w-full resize-none rounded-lg border bg-white p-3 pr-14 text-base max-sm:min-h-40 shadow-sm outline-none focus:outline-none focus-visible:ring-2 focus-visible:outline-none',
            inputClassName,
          )}
          data-testid={testId}
          {...(holdsEarlySearch && { [EARLY_SEARCH_ATTRIBUTE]: true })}
        />
        <button
          type="submit"
          aria-label="Search"
          disabled={disabled}
          className={cn(
            "bg-primary text-primary-foreground absolute right-3 bottom-3 flex size-9 cursor-pointer items-center justify-center rounded-lg after:absolute after:-inset-1 after:content-[''] disabled:opacity-60",
            buttonClassName,
            busy && 'disabled:opacity-100',
          )}
          data-testid={submitTestId}
        >
          {busy ? (
            <Loader2
              className="size-5 motion-safe:animate-spin"
              aria-hidden="true"
            />
          ) : (
            <ArrowUp className="size-5" aria-hidden="true" />
          )}
        </button>
      </div>
      <QueryLengthNote value={value} />
      {listClassName ? <div className={listClassName}>{list}</div> : list}
    </>
  );
}
