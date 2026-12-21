import { atom } from 'jotai';

/** The result card the reader is hovering or has keyboard focus in. */
export const hoveredCardIdAtom = atom<string | null>(null);

/** The result card the reader last picked, by a click on its pin or on the card. */
const pickedCardId = atom<string | null>(null);
/** Set once the pointer leaves a card, so a pick no longer outlines it. */
export const pickOutlineOffAtom = atom(false);
export const pickedCardIdAtom = atom(
  (get) => get(pickedCardId),
  (get, set, next: string | null | ((id: string | null) => string | null)) => {
    set(
      pickedCardId,
      typeof next === 'function' ? next(get(pickedCardId)) : next,
    );
    set(pickOutlineOffAtom, false);
  },
);

/** Result cards whose map pin the reader is hovering. */
export const pinHoveredCardIdsAtom = atom<readonly string[]>([]);

/** A result card a pin was clicked for, while it is not on the page shown. */
export const pinPageRequestAtom = atom<string | null>(null);

/** The card to scroll to and pick once the page a pin's result is on has loaded. */
export const pinArrivalAtom = atom<string | null>(null);

export const openCardIdAtom = atom<string | null>(null);
