import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';

import type {
  CrawlerTrafficCountsDto,
  CrawlerTrafficSeriesPointDto,
} from '../../../lib/api/generated/data-contracts';
import type { CrawlerTrafficGranularity, TimeWindow } from './analyticsCache';

dayjs.extend(utc);

const HOUR_MS = 3_600_000;

/** Chart bars picked by the user: UTC bucket starts (ms), both included. */
export interface BucketSelection {
  from: number;
  to: number;
}

/** `shed` is a retired outcome the generated client still lists. */
type Counts = Omit<CrawlerTrafficCountsDto, 'shed'>;
export type SeriesPoint = Counts & { bucket: number };

const NO_COUNTS: Counts = {
  blocked: 0,
  logged: 0,
  ipRateLimited: 0,
  rateLimited: 0,
  busy: 0,
  allowed: 0,
  total: 0,
};

function bucketMs(granularity: CrawlerTrafficGranularity): number {
  return granularity === 'hour' ? HOUR_MS : 24 * HOUR_MS;
}

/**
 * One point per hour or day of the window. Norse-API leaves out empty
 * buckets, which would put distant hours side by side on the chart.
 */
export function fillSeries(
  series: CrawlerTrafficSeriesPointDto[],
  { startAt, endAt }: TimeWindow,
  granularity: CrawlerTrafficGranularity,
): SeriesPoint[] {
  const step = bucketMs(granularity);
  const byBucket = new Map(
    series.map((point) => [Date.parse(point.bucket), point]),
  );
  const points: SeriesPoint[] = [];
  for (let t = Math.floor(startAt / step) * step; t <= endAt; t += step) {
    points.push({ ...NO_COUNTS, ...byBucket.get(t), bucket: t });
  }
  return points;
}

/** The two buckets in time order; null (no filter) when they span them all. */
export function selectBuckets(
  a: number,
  b: number,
  points: SeriesPoint[],
): BucketSelection | null {
  const from = Math.min(a, b);
  const to = Math.max(a, b);
  const coversAll =
    points.length > 0 &&
    from <= points[0].bucket &&
    to >= points[points.length - 1].bucket;
  return coversAll ? null : { from, to };
}

/** Shift-click: the selection stretched or cut to end at `bucket`. */
export function extendAnchor(
  selection: BucketSelection,
  bucket: number,
): number {
  return bucket < selection.from ? selection.to : selection.from;
}

/**
 * The time window to query for a selection. Norse-API includes the hour that
 * contains the end, so it stops 1 ms before the next bucket. Kept inside the
 * dashboard's own window: its first and last day can be partial, and the
 * table must match the bars.
 */
export function selectionWindow(
  { from, to }: BucketSelection,
  { startAt, endAt }: TimeWindow,
  granularity: CrawlerTrafficGranularity,
): TimeWindow {
  return {
    startAt: Math.max(from, startAt),
    endAt: Math.min(to + bucketMs(granularity) - 1, endAt),
  };
}

/** Start of a bucket: `Dec 20 14:00` or `Dec 20`. */
export function bucketLabel(
  bucket: number,
  granularity: CrawlerTrafficGranularity,
): string {
  return dayjs
    .utc(bucket)
    .format(granularity === 'hour' ? 'MMM DD HH:mm' : 'MMM DD');
}

/** End of a bucket: hours read as clock times (`15:00`), days as themselves. */
export function bucketEndLabel(
  bucket: number,
  granularity: CrawlerTrafficGranularity,
): string {
  return bucketLabel(
    granularity === 'hour' ? bucket + HOUR_MS : bucket,
    granularity,
  );
}

/** `Dec 20 14:00 – 15:00 UTC`, `Dec 20 23:00 – Dec 21 01:00 UTC`, `Dec 20 UTC`. */
export function selectionLabel(
  { from, to }: BucketSelection,
  granularity: CrawlerTrafficGranularity,
): string {
  const start = bucketLabel(from, granularity);
  if (granularity === 'day') {
    return from === to
      ? `${start} UTC`
      : `${start} – ${bucketLabel(to, granularity)} UTC`;
  }
  const end = dayjs.utc(to + HOUR_MS);
  const sameDay = end.isSame(dayjs.utc(from), 'day');
  return `${start} – ${end.format(sameDay ? 'HH:mm' : 'MMM DD HH:mm')} UTC`;
}
