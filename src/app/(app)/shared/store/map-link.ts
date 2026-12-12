import { atom } from 'jotai';

/** The result card the reader is hovering or has keyboard focus in. */
export const hoveredCardIdAtom = atom<string | null>(null);

/** The result card the reader last picked, by a click on its pin or on the card. */
export const pickedCardIdAtom = atom<string | null>(null);

/** Gold outline of a linked card and pin: 5.0:1 on white, 3:1 or more on map tiles. */
export const LINK_GOLD = '#a16207';
