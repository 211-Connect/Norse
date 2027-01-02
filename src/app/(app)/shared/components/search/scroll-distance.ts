export function scrollDistanceTracker(limitPx: number) {
  const last = new Map<object, number>();
  let moved = 0;
  return {
    seed(scroller: object, position: number) {
      last.clear();
      moved = 0;
      last.set(scroller, position);
    },
    movedPastLimit(scroller: object, position: number) {
      const before = last.get(scroller);
      last.set(scroller, position);
      if (before !== undefined) moved += Math.abs(position - before);
      return moved > limitPx;
    },
  };
}
