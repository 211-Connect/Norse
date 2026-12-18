const BASE_MS = 900;
const PER_SCREEN_MS = 500;
const PER_ZOOM_LEVEL_MS = 200;
const MAX_MS = 2800;

export function cameraDuration(
  screensAway: number,
  zoomLevelsAway: number,
): number {
  return Math.min(
    MAX_MS,
    Math.round(
      BASE_MS +
        PER_SCREEN_MS * screensAway +
        PER_ZOOM_LEVEL_MS * Math.abs(zoomLevelsAway),
    ),
  );
}
