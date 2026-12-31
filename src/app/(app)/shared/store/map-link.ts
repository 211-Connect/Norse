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

type OpenCard = {
  id: string;
  /** The place of the pin that opened the card: one card can have several. */
  pinPlace?: [number, number];
};
const openCard = atom<OpenCard | null>(null);

export const openCardIdAtom = atom(
  (get) => get(openCard)?.id ?? null,
  (get, set, next: string | null | ((id: string | null) => string | null)) => {
    const current = get(openCard)?.id ?? null;
    const id = typeof next === 'function' ? next(current) : next;
    if (id !== current) set(openCard, id === null ? null : { id });
  },
);

export const openPinPlaceAtom = atom((get) => get(openCard)?.pinPlace);

export const openCardFromPinAtom = atom(
  null,
  (_get, set, id: string, pinPlace: [number, number] | undefined) =>
    set(openCard, { id, pinPlace }),
);

/** Closes the open card when a pin opened it; a card opened in the list stays. */
export const closePinOpenedCardAtom = atom(null, (get, set) => {
  if (get(openCard)?.pinPlace) set(openCard, null);
});
