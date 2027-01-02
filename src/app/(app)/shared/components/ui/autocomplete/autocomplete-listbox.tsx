'use client';

import match from 'autosuggest-highlight/match';
import parse from 'autosuggest-highlight/parse';
import { Loader2Icon } from 'lucide-react';
import { CSSProperties, Fragment, MouseEvent, Ref } from 'react';

import { cn } from '@/app/(app)/shared/lib/utils';

import { useAppConfig } from '../../../hooks/use-app-config';
import { Badge } from '../badge';
import { SELECT_INTERACTIVE_ACTIVE_CLASSNAME } from '../select';
import { Separator } from '../separator';
import {
  AutocompleteOption,
  AutocompleteOptionGroup,
  IndexedAutocompleteOption,
} from './types';

type AutocompleteListboxProps = {
  id: string;
  ref: Ref<HTMLDivElement>;
  groups: AutocompleteOptionGroup[];
  activeIndex: number;
  /** Text whose matches are emphasized in each option. */
  highlightText: string;
  optionId: (index: number) => string;
  /** Adds a "loading" row while the list has no options yet. */
  loading: boolean;
  loadingLabel: string;
  className?: string;
  style?: CSSProperties;
  compact?: boolean;
  onListPointerDown: () => void;
  onListMouseLeave: () => void;
  onOptionMouseDown: (event: MouseEvent, option: AutocompleteOption) => void;
  onOptionMouseMove: (index: number) => void;
};

/** The open suggestion list. Purely presentational: all state lives in
 *  `useAutocomplete`. */
export function AutocompleteListbox({
  id,
  ref,
  groups,
  activeIndex,
  highlightText,
  optionId,
  loading,
  loadingLabel,
  className,
  style,
  compact = false,
  onListPointerDown,
  onListMouseLeave,
  onOptionMouseDown,
  onOptionMouseMove,
}: AutocompleteListboxProps) {
  return (
    <div
      id={id}
      ref={ref}
      role="listbox"
      data-testid="autocomplete-listbox"
      aria-multiselectable="false"
      className={cn(
        'animate-opacity-in z-10 mt-2 overflow-auto overscroll-contain bg-white',
        className,
      )}
      style={style}
      onTouchStart={onListPointerDown}
      onMouseDown={onListPointerDown}
      onMouseLeave={onListMouseLeave}
    >
      {loading && groups.length === 0 && (
        // Announced through the combobox's status region instead.
        <div
          className="text-muted-foreground flex items-center gap-2 px-3 py-2 text-xs"
          aria-hidden="true"
        >
          <Loader2Icon className="size-4 shrink-0 animate-spin" />
          {loadingLabel}
        </div>
      )}
      {groups.map((group, groupIndex) => {
        const groupId = `${id}-group-${groupIndex}`;

        return (
          <Fragment key={group.name ?? '_'}>
            {group.name === undefined ? (
              groupIndex !== 0 && <Separator />
            ) : (
              <h3
                id={groupId}
                className={cn(
                  'px-3 py-1 text-xs font-medium',
                  compact
                    ? 'mb-0.5 [&:not(:first-child)]:mt-1'
                    : 'mb-3 [&:not(:first-child)]:mt-3',
                )}
                role="presentation"
              >
                {group.name}
              </h3>
            )}
            <div
              className={cn('flex flex-col', compact ? 'gap-0.5' : 'gap-2')}
              role="group"
              aria-labelledby={group.name === undefined ? undefined : groupId}
            >
              {group.options.map((option) => (
                <AutocompleteListboxOption
                  key={option.index}
                  id={optionId(option.index)}
                  option={option}
                  isActive={activeIndex === option.index}
                  highlightText={highlightText}
                  onMouseDown={(event) => onOptionMouseDown(event, option)}
                  onMouseMove={() => onOptionMouseMove(option.index)}
                />
              ))}
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

type AutocompleteListboxOptionProps = {
  id: string;
  option: IndexedAutocompleteOption;
  isActive: boolean;
  highlightText: string;
  onMouseDown: (event: MouseEvent) => void;
  onMouseMove: () => void;
};

function AutocompleteListboxOption({
  id,
  option,
  isActive,
  highlightText,
  onMouseDown,
  onMouseMove,
}: AutocompleteListboxOptionProps) {
  const appConfig = useAppConfig();
  const { Icon } = option;
  const parts = parse(
    option.value,
    match(option.value, option.onPick ? '' : highlightText),
  );
  const showMore = option.showMore;

  return (
    <div
      id={id}
      role="option"
      data-testid={
        showMore
          ? 'search-need-suggestions-more'
          : option.onPick
            ? 'use-my-location-row'
            : 'autocomplete-option'
      }
      data-more-row={showMore ? '' : undefined}
      aria-label={
        showMore && option.group
          ? `${option.value}: ${option.group}`
          : undefined
      }
      aria-selected={isActive}
      className={cn(
        'flex cursor-pointer justify-between gap-2 px-3 py-2',
        isActive && SELECT_INTERACTIVE_ACTIVE_CLASSNAME,
      )}
      style={{ borderRadius: appConfig.brand.theme.borderRadius }}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
    >
      <span
        className={cn(
          'flex items-center gap-2 text-xs font-medium',
          isActive
            ? 'text-primary-foreground'
            : showMore
              ? 'text-muted-foreground'
              : 'text-primary',
        )}
      >
        {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
        <p>
          {(showMore ? [{ text: option.value, highlight: false }] : parts).map(
            (part, partIndex) => (
              <span
                key={partIndex}
                className={part.highlight ? 'font-semibold' : undefined}
              >
                {part.text}
              </span>
            ),
          )}
        </p>
      </span>

      {option.badge && (
        <Badge
          variant="outline"
          className={cn(
            'max-w-1/2 min-w-[100px] shrink-0 text-xs',
            isActive &&
              'border-primary-foreground/30 bg-primary-foreground/10 text-primary-foreground',
          )}
        >
          <p className="mx-auto min-w-0 truncate">{option.badge}</p>
        </Badge>
      )}
    </div>
  );
}
