import { atom } from 'jotai';

/** The result card the reader is hovering or has keyboard focus in. */
export const hoveredCardIdAtom = atom<string | null>(null);

/** Whether the mouse is over the result list, so the map waits to move back. */
export const pointerOverResultsAtom = atom(false);

/** The result card the reader last picked, by a click on its pin or on the card. */
export const pickedCardIdAtom = atom<string | null>(null);

/** Result cards whose map pin the reader is hovering. */
export const pinHoveredCardIdsAtom = atom<readonly string[]>([]);

/** A result card a pin was clicked for, while it is not on the page shown. */
export const pinPageRequestAtom = atom<string | null>(null);

/** The card to scroll to and pick once the page a pin's result is on has loaded. */
export const pinArrivalAtom = atom<string | null>(null);
