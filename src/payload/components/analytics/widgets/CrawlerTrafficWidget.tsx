'use client';

import dayjs from 'dayjs';
import { useAtomValue } from 'jotai';
import { type CSSProperties, useCallback, useMemo, useState } from 'react';

import type { CrawlerTrafficCountsDto } from '../../../../lib/api/generated/data-contracts';
import { botCategory, botEntry } from '@/lib/bot-policy';
import { analyticsDateRangeAtom } from '../DateRange';
import { type CrawlerTrafficGranularity, timeWindow } from '../analyticsCache';
import { CrawlerTrafficChart } from '../CrawlerTrafficChart';
import {
  type BucketSelection,
  bucketEndLabel,
  bucketLabel,
  fillSeries,
  selectBuckets,
  selectionLabel,
  selectionWindow,
  type SeriesPoint,
} from '../crawlerTrafficSelection';
import {
  type CrawlerSort,
  type CrawlerSortKey,
  DEFAULT_CRAWLER_SORT,
  nextCrawlerSort,
  sortCrawlerRows,
} from '../crawlerTrafficSort';
import type { DateRange } from '../types';
import {
  useAnalyticsCrawlerTraffic,
  useCrawlerTrafficWindow,
} from '../useAnalyticsData';
import { WidgetCard } from '../WidgetCard';
import { WidgetErrorState } from '../WidgetErrorState';
import { WidgetSkeleton } from '../WidgetSkeleton';
import { WIDGET_INFO, WidgetSlug } from '../widgetInfo';

/** Norse-API allows hourly buckets for ranges up to this many days. */
const MAX_HOURLY_RANGE_DAYS = 31;
const TOP_ROWS = 15;
const NO_POINTS: SeriesPoint[] = [];

type OutcomeKey = keyof Omit<SeriesPoint, 'total' | 'bucket'>;

interface OutcomeColumn {
  key: OutcomeKey;
  label: string;
  color: string;
  /** Tooltip and legend text (docs/blocked-traffic-analytics.md). */
  description: string;
}

const OUTCOMES: OutcomeColumn[] = [
  {
    key: 'blocked',
    label: 'Blocked',
    color: '#b91c1c',
    description: 'Bot protection denied it (403).',
  },
  {
    key: 'ipRateLimited',
    label: 'IP rate limited',
    color: '#be185d',
    description: 'Too many requests from one IP address (403, bot protection).',
  },
  {
    key: 'rateLimited',
    label: 'Rate limited',
    color: '#ea580c',
    description:
      "Over the site's, or this bot's, requests per minute across all servers (429).",
  },
  {
    key: 'busy',
    label: 'Busy',
    color: '#7c3aed',
    description: 'Too many requests at once on one server (429).',
  },
  {
    key: 'logged',
    label: 'Logged',
    color: '#ca8a04',
    description:
      'Would have been denied, but bot protection is not enforced on this site yet; served.',
  },
  {
    key: 'allowed',
    label: 'Allowed',
    color: '#15803d',
    description: 'An identified bot this site allows; served.',
  },
];

/** Our catalog category of a crawler (docs/bot-policy.md). */
function categoryLabel(crawler: string): string {
  if (crawler === '') return 'No bot named';
  return botCategory(botEntry(crawler).category).label;
}

function rangeDays(range: DateRange): number {
  if (typeof range === 'number') return range;
  return dayjs.utc(range.end).diff(dayjs.utc(range.start), 'day') + 1;
}

function crawlerLabel(crawler: string): string {
  return crawler === '' ? 'Unidentified' : crawler;
}

const toggleStyle = (active: boolean, disabled = false): CSSProperties => ({
  border: '1px solid var(--theme-elevation-200)',
  borderRadius: '0.375rem',
  padding: '0.25rem 0.625rem',
  fontSize: '0.8125rem',
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.5 : 1,
  background: active
    ? 'var(--theme-elevation-150)'
    : 'var(--theme-elevation-0)',
  fontWeight: active ? 600 : 400,
});

const cellStyle: CSSProperties = {
  padding: '0.375rem 0.5rem',
  borderBottom: '1px solid var(--theme-elevation-100)',
  textAlign: 'right',
  whiteSpace: 'nowrap',
};
const firstCellStyle: CSSProperties = { ...cellStyle, textAlign: 'left' };

function SortableHeading({
  sortKey,
  label,
  description,
  sort,
  onSort,
  style,
}: {
  sortKey: CrawlerSortKey;
  label: string;
  description?: string;
  sort: CrawlerSort;
  onSort: (key: CrawlerSortKey) => void;
  style: CSSProperties;
}) {
  const active = sort.key === sortKey;
  const arrow = sort.descending ? '↓' : '↑';
  return (
    <th
      scope="col"
      style={style}
      aria-sort={
        active ? (sort.descending ? 'descending' : 'ascending') : undefined
      }
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={description}
        style={{
          display: 'inline-flex',
          gap: '0.25rem',
          // The arrow goes on the inner side, so labels line up with cells.
          flexDirection: style.textAlign === 'right' ? 'row-reverse' : 'row',
          background: 'none',
          border: 0,
          padding: 0,
          font: 'inherit',
          color: 'inherit',
          cursor: 'pointer',
        }}
      >
        {label}
        {/* Always rendered, so columns keep their width when the sort moves. */}
        <span
          aria-hidden="true"
          style={{ visibility: active ? 'visible' : 'hidden' }}
        >
          {arrow}
        </span>
      </button>
    </th>
  );
}

function CountsTable({
  firstHeading,
  rows,
  outcomes,
  sort,
  onSort,
}: {
  firstHeading: string;
  outcomes: OutcomeColumn[];
  rows: {
    key: string;
    label: string;
    detail?: string;
    counts: CrawlerTrafficCountsDto;
  }[];
  sort: CrawlerSort;
  onSort: (key: CrawlerSortKey) => void;
}) {
  if (rows.length === 0) {
    return (
      <p style={{ color: 'var(--theme-elevation-500)', fontSize: '0.875rem' }}>
        Nothing counted in this period.
      </p>
    );
  }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: '0.875rem',
        }}
      >
        <thead>
          <tr>
            <SortableHeading
              sortKey="label"
              label={firstHeading}
              sort={sort}
              onSort={onSort}
              style={firstCellStyle}
            />
            {outcomes.map((outcome) => (
              <SortableHeading
                key={outcome.key}
                sortKey={outcome.key}
                label={outcome.label}
                description={outcome.description}
                sort={sort}
                onSort={onSort}
                style={cellStyle}
              />
            ))}
            <SortableHeading
              sortKey="total"
              label="Total"
              sort={sort}
              onSort={onSort}
              style={cellStyle}
            />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td style={firstCellStyle}>
                {row.label}
                {row.detail && (
                  <span
                    style={{
                      color: 'var(--theme-elevation-500)',
                      marginLeft: '0.5rem',
                      fontSize: '0.75rem',
                    }}
                  >
                    {row.detail}
                  </span>
                )}
              </td>
              {outcomes.map((outcome) => (
                <td key={outcome.key} style={cellStyle}>
                  {row.counts[outcome.key].toLocaleString()}
                </td>
              ))}
              <td style={{ ...cellStyle, fontWeight: 600 }}>
                {row.counts.total.toLocaleString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OutcomeLegend({ outcomes }: { outcomes: OutcomeColumn[] }) {
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: '0.25rem 0.75rem',
        margin: 0,
        fontSize: '0.8125rem',
        color: 'var(--theme-elevation-600)',
      }}
    >
      {outcomes.map((outcome) => (
        <div key={outcome.key} style={{ display: 'contents' }}>
          <dt style={{ fontWeight: 600 }}>{outcome.label}</dt>
          <dd style={{ margin: 0 }}>{outcome.description}</dd>
        </div>
      ))}
    </dl>
  );
}

const selectStyle: CSSProperties = {
  border: '1px solid var(--theme-elevation-200)',
  borderRadius: '0.375rem',
  padding: '0.25rem 0.375rem',
  fontSize: '0.8125rem',
  background: 'var(--theme-elevation-0)',
  color: 'var(--theme-text)',
};

/** The chart selection as two lists: exact hours, and keyboard access. */
function BucketRangePicker({
  points,
  granularity,
  selection,
  onSelect,
}: {
  points: SeriesPoint[];
  granularity: CrawlerTrafficGranularity;
  selection: BucketSelection | null;
  onSelect: (selection: BucketSelection | null) => void;
}) {
  if (points.length === 0) return null;
  const from = selection?.from ?? points[0].bucket;
  const to = selection?.to ?? points[points.length - 1].bucket;

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.5rem',
        alignItems: 'center',
        fontSize: '0.8125rem',
      }}
    >
      <label>
        From{' '}
        <select
          style={selectStyle}
          value={from}
          onChange={(event) => {
            const next = Number(event.target.value);
            onSelect(selectBuckets(next, Math.max(next, to), points));
          }}
        >
          {points.map(({ bucket }) => (
            <option key={bucket} value={bucket}>
              {bucketLabel(bucket, granularity)}
            </option>
          ))}
        </select>
      </label>
      <label>
        To{' '}
        <select
          style={selectStyle}
          value={to}
          onChange={(event) => {
            const next = Number(event.target.value);
            onSelect(selectBuckets(Math.min(from, next), next, points));
          }}
        >
          {points.map(({ bucket }) => (
            <option key={bucket} value={bucket}>
              {bucketEndLabel(bucket, granularity)}
            </option>
          ))}
        </select>
      </label>
      <span>UTC</span>
      {selection && (
        <button
          type="button"
          style={toggleStyle(false)}
          onClick={() => onSelect(null)}
        >
          Clear selection
        </button>
      )}
      <span style={{ color: 'var(--theme-elevation-500)' }}>
        Click a bar, or drag across bars, to see its crawlers.
      </span>
    </div>
  );
}

function sumCounts(
  a: CrawlerTrafficCountsDto,
  b: CrawlerTrafficCountsDto,
): CrawlerTrafficCountsDto {
  const out = { ...a };
  for (const key of Object.keys(b) as (keyof CrawlerTrafficCountsDto)[]) {
    if (typeof b[key] === 'number') out[key] = (a[key] ?? 0) + b[key];
  }
  return out;
}

/**
 * The selected tenant's requests per crawler and outcome, from Norse's
 * hourly counters (not Umami).
 */
export default function CrawlerTrafficWidget() {
  const range = useAtomValue(analyticsDateRangeAtom);
  const hourlyAllowed = rangeDays(range) <= MAX_HOURLY_RANGE_DAYS;

  const [preferHourly, setPreferHourly] = useState(true);
  const granularity: CrawlerTrafficGranularity =
    preferHourly && hourlyAllowed ? 'hour' : 'day';

  const { loading, error, data, refetch } =
    useAnalyticsCrawlerTraffic(granularity);

  const outcomes = OUTCOMES;

  // Recomputed per response, as each one has its own "now".
  const dataWindow = useMemo(
    () => (data ? timeWindow(range) : null),
    [data, range],
  );
  const points = useMemo(
    () =>
      data && dataWindow
        ? fillSeries(data.series, dataWindow, granularity)
        : NO_POINTS,
    [data, dataWindow, granularity],
  );

  const [showAll, setShowAll] = useState(false);

  // A selection belongs to the response it was made on, so a new tenant,
  // date range or bucket size drops it.
  const [picked, setPicked] = useState<{
    data: typeof data;
    range: DateRange;
    granularity: CrawlerTrafficGranularity;
    selection: BucketSelection | null;
  } | null>(null);
  const selection =
    picked?.data === data &&
    picked.range === range &&
    picked.granularity === granularity
      ? picked.selection
      : null;
  const setSelection = useCallback(
    (next: BucketSelection | null) => {
      setPicked({ data, range, granularity, selection: next });
      setShowAll(false);
    },
    [data, range, granularity],
  );
  const selected = useCrawlerTrafficWindow(
    selection && dataWindow
      ? selectionWindow(selection, dataWindow, granularity)
      : null,
  );
  const tableData = selection ? selected.data : data;

  // One row per crawler: the API groups by the stored classification too,
  // which the catalog category replaces.
  const crawlerRows = useMemo(() => {
    const byCrawler = new Map<string, CrawlerTrafficCountsDto>();
    for (const row of tableData?.byCrawler ?? []) {
      const { crawler, classification: _classification, ...counts } = row;
      const prev = byCrawler.get(crawler);
      byCrawler.set(crawler, prev ? sumCounts(prev, counts) : counts);
    }
    return [...byCrawler].map(([crawler, counts]) => ({
      key: crawler,
      label: crawlerLabel(crawler),
      detail: categoryLabel(crawler),
      counts,
    }));
  }, [tableData]);

  // Kept here, not in the table, which unmounts while a selection loads.
  const [sort, setSort] = useState<CrawlerSort>(DEFAULT_CRAWLER_SORT);
  // Sorted before the cut to TOP_ROWS: "top" follows the chosen column.
  const sortedRows = useMemo(
    () => sortCrawlerRows(crawlerRows, sort),
    [crawlerRows, sort],
  );

  if (loading && !data) {
    return <WidgetSkeleton height="640px" count={1} shimmerHeight={560} />;
  }
  if (error) {
    return (
      <WidgetErrorState
        title="Could not load crawler traffic."
        description="Please contact the support team."
        onRetry={refetch}
        retrying={loading}
      />
    );
  }

  return (
    <WidgetCard
      title="Crawler traffic"
      description={WIDGET_INFO[WidgetSlug.CrawlerTraffic]}
      bordered
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.5rem',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', gap: '0.25rem' }}>
          <button
            type="button"
            style={toggleStyle(granularity === 'hour', !hourlyAllowed)}
            onClick={() => setPreferHourly(true)}
            disabled={!hourlyAllowed}
            aria-pressed={granularity === 'hour'}
            title={
              hourlyAllowed
                ? undefined
                : `Hourly is available for ranges up to ${MAX_HOURLY_RANGE_DAYS} days`
            }
          >
            Hourly
          </button>
          <button
            type="button"
            style={toggleStyle(granularity === 'day')}
            onClick={() => setPreferHourly(false)}
            aria-pressed={granularity === 'day'}
          >
            Daily
          </button>
        </div>
        <span
          style={{
            marginLeft: 'auto',
            fontSize: '0.875rem',
            color: 'var(--theme-elevation-600)',
          }}
        >
          {(data?.totals.total ?? 0).toLocaleString()} requests counted
        </span>
      </div>

      <CrawlerTrafficChart
        points={points}
        outcomes={outcomes}
        granularity={granularity}
        selection={selection}
        onSelect={setSelection}
      />
      <BucketRangePicker
        points={points}
        granularity={granularity}
        selection={selection}
        onSelect={setSelection}
      />

      <h4
        style={{ margin: '0.5rem 0 0', fontSize: '0.9375rem' }}
        aria-live="polite"
      >
        {selection
          ? `Crawlers, ${selectionLabel(selection, granularity)}`
          : 'Top crawlers'}
        {selection && !selected.loading && selected.data && (
          <span style={{ fontWeight: 400 }}>
            {' '}
            · {selected.data.totals.total.toLocaleString()} requests
          </span>
        )}
      </h4>
      {selection && selected.error ? (
        <WidgetErrorState
          title="Could not load the crawlers of this period."
          description="Please contact the support team."
          onRetry={selected.refetch}
          retrying={selected.loading}
        />
      ) : selection && !selected.data ? (
        <p style={{ margin: 0, fontSize: '0.875rem' }}>Loading…</p>
      ) : (
        <div
          aria-busy={selected.loading}
          style={{ opacity: selected.loading ? 0.5 : 1 }}
        >
          <CountsTable
            firstHeading="Crawler"
            rows={showAll ? sortedRows : sortedRows.slice(0, TOP_ROWS)}
            outcomes={outcomes}
            sort={sort}
            onSort={(key) => setSort((prev) => nextCrawlerSort(prev, key))}
          />
          {crawlerRows.length > TOP_ROWS && (
            <button
              type="button"
              style={{ ...toggleStyle(false), marginTop: '0.5rem' }}
              onClick={() => setShowAll(!showAll)}
              aria-expanded={showAll}
            >
              {showAll
                ? `Show top ${TOP_ROWS}`
                : `Show all ${crawlerRows.length}`}
            </button>
          )}
        </div>
      )}
      <OutcomeLegend outcomes={outcomes} />
    </WidgetCard>
  );
}
