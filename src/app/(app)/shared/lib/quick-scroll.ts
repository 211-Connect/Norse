export const QUICK_SCROLL_MS = 260;
export const INSTANT_SCROLL_DISTANCE_PX = 2500;

export const scrollDurationMs = (
  distancePx: number,
  reducedMotion: boolean,
  instantBeyondPx = INSTANT_SCROLL_DISTANCE_PX,
): number =>
  reducedMotion || Math.abs(distancePx) > instantBeyondPx ? 0 : QUICK_SCROLL_MS;

const easeOut = (progress: number) => 1 - (1 - progress) ** 3;

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Scroller = Element | Window;

const topOf = (scroller: Scroller) =>
  scroller instanceof Window ? scroller.scrollY : scroller.scrollTop;

const setTop = (scroller: Scroller, top: number) => {
  if (scroller instanceof Window)
    scroller.scrollTo({ top, behavior: 'instant' });
  else scroller.scrollTop = top;
};

export function quickScrollTo(
  scroller: Scroller,
  top: number,
  instantBeyondPx?: number,
) {
  const from = topOf(scroller);
  if (top === from) return;
  const duration = scrollDurationMs(
    top - from,
    prefersReducedMotion(),
    instantBeyondPx,
  );
  if (duration === 0) {
    setTop(scroller, top);
    return;
  }

  const start = performance.now();
  const step = (now: number) => {
    const progress = Math.min((now - start) / duration, 1);
    setTop(scroller, from + (top - from) * easeOut(progress));
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
