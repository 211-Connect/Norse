import { atom } from 'jotai';

/** The result card the reader is hovering or has keyboard focus in. */
export const hoveredCardIdAtom = atom<string | null>(null);

/** The result card the reader last picked, by a click on its pin or on the card. */
export const pickedCardIdAtom = atom<string | null>(null);

/** Gold outline of a linked card and pin: 5.0:1 on white, 3:1 or more on map tiles. */
/** Fill of the pin of the result card the reader is on. */
export const LINK_YELLOW = '#facc15';

export const LINK_GOLD = '#a16207';

/** Result cards whose map pin the reader is hovering. */
export const pinHoveredCardIdsAtom = atom<readonly string[]>([]);

/** A result card a pin was clicked for, while it is not on the page shown. */
export const pinPageRequestAtom = atom<string | null>(null);

/** The card to scroll to and pick once the page a pin's result is on has loaded. */
export const pinArrivalAtom = atom<string | null>(null);
