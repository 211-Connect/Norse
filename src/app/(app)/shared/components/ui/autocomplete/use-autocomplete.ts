'use client';

import {
  ChangeEvent,
  CompositionEvent,
  FocusEvent,
  KeyboardEvent,
  MouseEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useOnPointerDownOutside } from '../../../hooks/use-on-pointer-down-outside';
import { enterAction } from './enter-action';
import { groupAutocompleteOptions } from './group-options';
import { highlightedIndex } from './highlighted-index';
import {
  AutocompleteOption,
  AutocompleteProps,
  IndexedAutocompleteOption,
} from './types';

export const SKIP_BLUR_PICK_SELECTOR = '[data-skip-blur-pick]';

/** No option highlighted: the input shows what the user typed. */
const NONE = -1;

/** Delay before focusing the input opens the list. */
const OPEN_ON_FOCUS_DELAY_MS = 100;

type UseAutocompleteParams = Pick<
  AutocompleteProps,
  | 'value'
  | 'defaultOpen'
  | 'blockMode'
  | 'autoSelectIndex'
  | 'autoSelectOnBlurIndex'
  | 'skipBlurPickWhenEmpty'
  | 'onInputChange'
  | 'onCommit'
  | 'onClear'
  | 'onDecommit'
  | 'onEscape'
  | 'loading'
  | 'waitForOptions'
  | 'valueCommitted'
  | 'commitRef'
> & { options: AutocompleteOption[] };

/**
 * State and interaction rules of the `Autocomplete` combobox.
 *
 * Model:
 * - `typedText` — what the user typed, or the last committed value. Used to
 *   highlight matches, and shown again when no option is highlighted.
 * - `inputText` — what the input displays: `typedText`, or the highlighted
 *   option's value while navigating with the keyboard/mouse (a preview).
 * - `highlighted` — the highlighted option itself, so new options never change
 *   which one is picked. `activeIndex` is its place in `flatOptions` (display
 *   order), `NONE` when nothing is highlighted or it left the list.
 *
 * Nothing reaches the caller while the user is merely navigating. Typing
 * echoes through `onInputChange`; a value is *settled* only by `commit()` →
 * `onCommit` (click, Enter, Tab, Escape on a highlighted option, or
 * blur-autoselect).
 */
export function useAutocomplete({
  options,
  value,
  defaultOpen = false,
  blockMode = false,
  autoSelectIndex,
  autoSelectOnBlurIndex,
  skipBlurPickWhenEmpty,
  onInputChange,
  onCommit,
  onClear,
  onDecommit,
  onEscape,
  loading = false,
  waitForOptions = false,
  valueCommitted = false,
  commitRef,
}: UseAutocompleteParams) {
  const listboxId = useId();
  const { groups, flatOptions } = useMemo(
    () => groupAutocompleteOptions(options),
    [options],
  );

  const [open, setOpen] = useState(defaultOpen);
  const [highlighted, setHighlighted] =
    useState<IndexedAutocompleteOption | null>(null);
  const activeIndex = highlightedIndex(flatOptions, highlighted);
  const [inputText, setInputText] = useState(value ?? '');
  const [typedText, setTypedText] = useState(value ?? '');

  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const clearButtonRef = useRef<HTMLButtonElement>(null);
  const isComposingRef = useRef(false);
  /** The user is touching/scrolling the list itself: keep it open on blur. */
  const keepOpenOnBlurRef = useRef(false);
  const skipBlurPickRef = useRef(false);
  /** Focus is being restored programmatically (after clearing): don't open. */
  const skipNextFocusOpenRef = useRef(false);
  const highlightedByKeyRef = useRef(false);
  const openOnFocusTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pendingCommitRef = useRef<{ form: HTMLFormElement | null } | null>(
    null,
  );

  // The caller owns the committed value; mirror outside changes into the
  // field (e.g. "Everywhere" after clearing, or "use my location").
  useEffect(() => {
    setInputText(value ?? '');
    setTypedText(value ?? '');
  }, [value]);

  useEffect(() => () => clearTimeout(openOnFocusTimerRef.current), []);

  const selectedOption = useMemo(
    () => flatOptions.find((option) => option.value === value),
    [flatOptions, value],
  );
  const isBlockCommitted =
    blockMode && (valueCommitted || Boolean(selectedOption)) && !highlighted;

  const optionId = (index: number) => `${listboxId}-option-${index}`;

  const moveCaretToEnd = (text: string) => {
    const input = inputRef.current;
    if (input) {
      input.selectionStart = input.selectionEnd = text.length;
    }
  };

  const closeList = () => {
    setOpen(false);
    setHighlighted(null);
    keepOpenOnBlurRef.current = false;
  };

  /** Highlights an option (or `NONE`) and previews it in the input. */
  const highlight = (index: number, { scroll = true } = {}) => {
    const option = flatOptions[index];
    const text = option && !option.onPick ? option.value : typedText;

    highlightedByKeyRef.current = scroll;
    setHighlighted(option ?? null);
    setInputText(text);
    moveCaretToEnd(text);

    if (!scroll) {
      return;
    }
    if (index === NONE) {
      listboxRef.current?.scrollTo({ top: 0 });
    } else {
      document
        .getElementById(optionId(index))
        ?.scrollIntoView({ block: 'nearest', inline: 'start' });
    }
  };

  const commit = (text: string, option?: AutocompleteOption) => {
    setInputText(text);
    setTypedText(text);
    onInputChange?.(text);
    onCommit?.(text, option);
  };

  const select = (option: AutocompleteOption) => {
    closeList();
    if (option.onPick) {
      setInputText(value ?? '');
      setTypedText(value ?? '');
      option.onPick();
      return;
    }
    commit(option.value, option);
  };

  const keyboardActionRow = () =>
    highlightedByKeyRef.current ? highlighted?.onPick : undefined;

  /** Enter/Tab: the highlighted option, else `autoSelectIndex`, else the
   *  text as typed — so a typed value is never silently discarded. */
  const commitFromKeyboard = () => {
    const option =
      (highlighted?.onPick ? null : highlighted) ??
      (autoSelectIndex != null ? flatOptions[autoSelectIndex] : undefined);
    commit(option?.value ?? inputText, option);
  };

  const mustWait = () => enterAction({ waitForOptions, loading }) === 'wait';

  if (commitRef) {
    commitRef.current = (form) => {
      if (mustWait()) {
        pendingCommitRef.current = { form: form ?? null };
        return;
      }
      closeList();
      commitFromKeyboard();
      if (form) {
        setTimeout(() => form.requestSubmit(), 0);
      }
    };
  }

  useEffect(() => {
    const pending = pendingCommitRef.current;
    if (!pending || loading) return;
    pendingCommitRef.current = null;
    closeList();
    commitFromKeyboard();
    if (pending.form) {
      const { form } = pending;
      setTimeout(() => form.requestSubmit(), 0);
    }
  }, [loading, flatOptions]);

  const type = (text: string) => {
    pendingCommitRef.current = null;
    setHighlighted(null);
    setTypedText(text);
    setInputText(text);
    onInputChange?.(text);
    setOpen(true);
  };

  /** blockMode: a keypress replaces the whole committed value. */
  const replaceCommittedValue = (text: string) => {
    pendingCommitRef.current = null;
    onDecommit?.(text);
    setHighlighted(null);
    setTypedText(text);
    setInputText(text);
    setOpen(text.length > 0);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // IME composition uses key events (arrows included) to pick candidates.
    if (
      isComposingRef.current ||
      event.nativeEvent.isComposing ||
      event.key === 'Process'
    ) {
      return;
    }

    const hasModifier = event.ctrlKey || event.metaKey || event.altKey;
    if (isBlockCommitted && !hasModifier) {
      if (event.key.length === 1) {
        event.preventDefault();
        replaceCommittedValue(event.key);
        return;
      }
      if (event.key === 'Backspace' || event.key === 'Delete') {
        event.preventDefault();
        replaceCommittedValue('');
        return;
      }
    }

    const count = flatOptions.length;
    const lastIndex = count - 1;

    switch (event.key) {
      case 'ArrowDown':
        if (!open) {
          setOpen(true);
        } else {
          // Past the last option, wrap back to the typed text.
          highlight(activeIndex >= lastIndex ? NONE : activeIndex + 1);
        }
        return;

      case 'ArrowUp':
        if (open) {
          event.preventDefault();
          // Above the typed text, wrap to the last option.
          highlight(activeIndex === NONE ? lastIndex : activeIndex - 1);
        }
        return;

      case 'ArrowLeft':
      case 'ArrowRight':
        // Editing resumes from the typed text.
        if (highlighted) {
          highlight(NONE);
        }
        return;

      case 'Home':
      case 'End':
        if (open) {
          event.preventDefault();
          highlight(count === 0 ? NONE : event.key === 'Home' ? 0 : lastIndex);
        }
        return;

      case 'Escape': {
        if (!open) {
          return;
        }
        closeList();
        if (highlighted && !highlighted.onPick) {
          commit(highlighted.value, highlighted);
        } else {
          onEscape?.();
        }
        return;
      }

      case 'Tab':
        // Not prevented: focus still moves on (e.g. to the clear button).
        if (open) {
          if (mustWait()) {
            pendingCommitRef.current = { form: null };
            return;
          }
          closeList();
          commitFromKeyboard();
        }
        return;

      case 'Enter': {
        if (!open) {
          return; // The browser submits the form natively.
        }
        event.preventDefault();
        if (highlighted && keyboardActionRow()) {
          select(highlighted);
          return;
        }
        if (mustWait()) {
          pendingCommitRef.current = {
            form: event.currentTarget.closest('form'),
          };
          return;
        }
        closeList();
        commitFromKeyboard();

        // Submit after the commit's state updates have rendered.
        const form = event.currentTarget.closest('form');
        if (form) {
          setTimeout(() => form.requestSubmit(), 0);
        }
        return;
      }
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const text = event.target.value;

    // Mid-composition text is shown but not searched for yet.
    if (
      isComposingRef.current ||
      (event.nativeEvent as InputEvent).isComposing
    ) {
      setInputText(text);
      return;
    }

    type(text);
  };

  const handleCompositionStart = () => {
    isComposingRef.current = true;
  };

  const handleCompositionEnd = (event: CompositionEvent<HTMLInputElement>) => {
    isComposingRef.current = false;
    type(event.currentTarget.value);
  };

  const handleClick = () => {
    if (!open) {
      inputRef.current?.select();
    }
    setOpen(true);
  };

  const handleFocus = () => {
    keepOpenOnBlurRef.current = false;

    if (skipNextFocusOpenRef.current) {
      skipNextFocusOpenRef.current = false;
      return;
    }

    clearTimeout(openOnFocusTimerRef.current);
    openOnFocusTimerRef.current = setTimeout(
      () => setOpen(true),
      OPEN_ON_FOCUS_DELAY_MS,
    );
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    clearTimeout(openOnFocusTimerRef.current);

    const nextFocus = event.relatedTarget as Node | null;
    const isInteractingWithList =
      keepOpenOnBlurRef.current ||
      Boolean(nextFocus && listboxRef.current?.contains(nextFocus));

    const leavingToSkipPick =
      skipBlurPickRef.current ||
      (nextFocus instanceof Element &&
        nextFocus.closest(SKIP_BLUR_PICK_SELECTOR) != null);
    skipBlurPickRef.current = false;

    if (
      autoSelectOnBlurIndex != null &&
      !leavingToSkipPick &&
      !(skipBlurPickWhenEmpty && inputText.trim() === '') &&
      !selectedOption &&
      !isInteractingWithList &&
      !mustWait() &&
      !pendingCommitRef.current
    ) {
      const option = flatOptions[autoSelectOnBlurIndex];
      if (option) {
        select(option);
      }
    }

    if (!isInteractingWithList && nextFocus !== clearButtonRef.current) {
      closeList();
    }
  };

  const handleClear = (event?: MouseEvent) => {
    event?.preventDefault();
    setHighlighted(null);

    if (onClear) {
      onClear();
    } else {
      setInputText('');
      onInputChange?.('');
    }

    setTypedText('');
    setOpen(false);

    // Return focus to the input without re-opening stale suggestions.
    if (document.activeElement !== inputRef.current) {
      skipNextFocusOpenRef.current = true;
      inputRef.current?.focus();
    }
  };

  /** Pressing the list outside an option (scrollbar, group header, touch
   *  scrolling): drop the input focus — hides the mobile keyboard — while
   *  keeping the list open. */
  const handleListPointerDown = () => {
    keepOpenOnBlurRef.current = true;
    inputRef.current?.blur();
  };

  const handleOptionMouseDown = (
    event: MouseEvent,
    option: AutocompleteOption,
  ) => {
    // Keeps focus in the input and stops the list-level handler above.
    event.preventDefault();
    event.stopPropagation();
    select(option);
  };

  // `mousemove` rather than `mouseenter`: options scrolling under a resting
  // pointer during keyboard navigation must not steal the highlight.
  const handleOptionMouseMove = (index: number) => {
    if (index !== activeIndex) {
      highlight(index, { scroll: false });
    }
  };

  const handleListMouseLeave = () => {
    if (highlighted) {
      highlight(NONE, { scroll: false });
    }
  };

  const handlePointerDownOutside = useCallback((event: PointerEvent) => {
    if (
      listboxRef.current?.contains(event.target as Node) ||
      (event.target instanceof Element &&
        event.target.closest('[data-dismiss-keep]'))
    ) {
      return;
    }
    setOpen(false);
    setHighlighted(null);
    keepOpenOnBlurRef.current = false;
    skipBlurPickRef.current =
      event.target instanceof Element &&
      event.target.closest(SKIP_BLUR_PICK_SELECTOR) != null;
    inputRef.current?.blur();
    skipBlurPickRef.current = false;
  }, []);

  useOnPointerDownOutside(wrapperRef, handlePointerDownOutside);

  return {
    open,
    activeIndex,
    inputText,
    typedText,
    groups,
    optionCount: flatOptions.length,
    listboxId,
    optionId,
    refs: { wrapperRef, inputRef, listboxRef, clearButtonRef },
    inputHandlers: {
      onKeyDown: handleKeyDown,
      onChange: handleChange,
      onCompositionStart: handleCompositionStart,
      onCompositionEnd: handleCompositionEnd,
      onClick: handleClick,
      onFocus: handleFocus,
      onBlur: handleBlur,
    },
    listHandlers: {
      onListPointerDown: handleListPointerDown,
      onListMouseLeave: handleListMouseLeave,
      onOptionMouseDown: handleOptionMouseDown,
      onOptionMouseMove: handleOptionMouseMove,
    },
    clear: handleClear,
  };
}
