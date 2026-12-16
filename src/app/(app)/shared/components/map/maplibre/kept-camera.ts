type Camera = { center: [number, number]; zoom: number };

let kept: (Camera & { frameKey: string }) | null = null;

/** Holds a map's view across a visit to another page. */
export const keepCamera = (frameKey: string, camera: Camera) => {
  kept = { frameKey, ...camera };
};

export const forgetCamera = () => {
  kept = null;
};

/** The view held for this search. Another search's map drops it. */
export const keptCamera = (frameKey: string): Camera | null => {
  if (!frameKey || !kept) return null;
  if (kept.frameKey !== frameKey) kept = null;
  return kept && { center: kept.center, zoom: kept.zoom };
};
