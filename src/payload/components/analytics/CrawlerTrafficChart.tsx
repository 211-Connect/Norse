'use client';

import {
  type CSSProperties,
  memo,
  type PointerEvent,
  useEffect,
  useState,
} from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  usePlotArea,
  XAxis,
  YAxis,
} from 'recharts';

import type { CrawlerTrafficGranularity } from './analyticsCache';
import {
  type BucketSelection,
  bucketLabel,
  extendAnchor,
  selectBuckets,
  selectionLabel,
  type SeriesPoint,
} from './crawlerTrafficSelection';

interface ChartOutcome {
  key: keyof SeriesPoint;
  label: string;
  color: string;
}

type PlotArea = ReturnType<typeof usePlotArea>;

/** Hands the plot area's position, known only inside the chart, to its parent. */
function PlotAreaProbe({
  onChange,
}: {
  onChange: (plotArea: PlotArea) => void;
}) {
  const plotArea = usePlotArea();
  useEffect(() => onChange(plotArea), [plotArea, onChange]);
  return null;
}

/** Memoized: 31 days are over 4,000 bars, too many to render on each drag step. */
const Bars = memo(function Bars({
  points,
  outcomes,
  granularity,
  onPlotArea,
}: {
  points: SeriesPoint[];
  outcomes: ChartOutcome[];
  granularity: CrawlerTrafficGranularity;
  onPlotArea: (plotArea: PlotArea) => void;
}) {
  return (
    <ResponsiveContainer
      width="100%"
      height="100%"
      initialDimension={{ width: 1, height: 1 }}
    >
      <BarChart
        data={points}
        margin={{ top: 5, right: 20, left: 0, bottom: 5 }}
      >
        <PlotAreaProbe onChange={onPlotArea} />
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
        <XAxis
          dataKey="bucket"
          tick={{ fontSize: 12 }}
          minTickGap={16}
          tickFormatter={(bucket) => bucketLabel(bucket, granularity)}
        />
        <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
        <Tooltip
          labelFormatter={(bucket) =>
            selectionLabel(
              { from: Number(bucket), to: Number(bucket) },
              granularity,
            )
          }
        />
        <Legend />
        {outcomes.map((outcome) => (
          <Bar
            key={outcome.key}
            dataKey={outcome.key}
            name={outcome.label}
            stackId="outcome"
            fill={outcome.color}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
});

/**
 * Requests per hour or day, stacked by outcome. Click a bar to select it
 * (again to clear), drag across bars or shift-click to select a range.
 */
export function CrawlerTrafficChart({
  points,
  outcomes,
  granularity,
  selection,
  onSelect,
}: {
  points: SeriesPoint[];
  outcomes: ChartOutcome[];
  granularity: CrawlerTrafficGranularity;
  selection: BucketSelection | null;
  onSelect: (selection: BucketSelection | null) => void;
}) {
  // Buckets under the pointer when the drag started and now.
  const [drag, setDrag] = useState<{ anchor: number; head: number } | null>(
    null,
  );

  const [plotArea, setPlotArea] = useState<PlotArea>(undefined);

  // From the pointer position, not Recharts' own mouse callbacks: those run
  // asynchronously, so a quick click or tap would be over before they start.
  const bucketAt = (event: PointerEvent<HTMLDivElement>, clamp: boolean) => {
    if (!plotArea || points.length === 0) return undefined;
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left - plotArea.x;
    const y = event.clientY - box.top - plotArea.y;
    const inside =
      x >= 0 && x < plotArea.width && y >= 0 && y <= plotArea.height;
    if (!inside && !clamp) return undefined;
    const index = Math.floor((x / plotArea.width) * points.length);
    return points[Math.max(0, Math.min(index, points.length - 1))].bucket;
  };

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    const bucket = bucketAt(event, false);
    if (bucket === undefined || event.button !== 0) return;
    // Keeps the drag when the pointer leaves the chart.
    event.currentTarget.setPointerCapture(event.pointerId);
    const anchor =
      event.shiftKey && selection ? extendAnchor(selection, bucket) : bucket;
    setDrag({ anchor, head: bucket });
  };

  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const bucket = bucketAt(event, true);
    if (bucket !== undefined && bucket !== drag.head) {
      setDrag({ ...drag, head: bucket });
    }
  };

  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const { anchor } = drag;
    const head = bucketAt(event, true) ?? drag.head;
    const isSelectedBar =
      anchor === head && selection?.from === head && selection.to === head;
    onSelect(isSelectedBar ? null : selectBuckets(anchor, head, points));
    setDrag(null);
  };

  const highlighted = drag
    ? {
        from: Math.min(drag.anchor, drag.head),
        to: Math.max(drag.anchor, drag.head),
      }
    : selection;
  let highlight: CSSProperties | null = null;
  if (highlighted && plotArea && points.length > 0) {
    // Every bucket has a bar slot of the same width.
    const slot = plotArea.width / points.length;
    const step = points.length > 1 ? points[1].bucket - points[0].bucket : 1;
    const first = (highlighted.from - points[0].bucket) / step;
    const last = (highlighted.to - points[0].bucket) / step;
    highlight = {
      left: plotArea.x + first * slot,
      top: plotArea.y,
      width: (last - first + 1) * slot,
      height: plotArea.height,
    };
  }

  return (
    <div
      style={{
        position: 'relative',
        height: '320px',
        cursor: 'pointer',
        userSelect: 'none',
        touchAction: 'pan-y',
      }}
      // No focus outline around the whole chart on click.
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={finishDrag}
      onPointerCancel={() => setDrag(null)}
    >
      <Bars
        points={points}
        outcomes={outcomes}
        granularity={granularity}
        onPlotArea={setPlotArea}
      />
      {highlight && (
        <div
          style={{
            position: 'absolute',
            ...highlight,
            background: 'rgb(37 99 235 / 0.15)',
            border: '1px solid rgb(37 99 235 / 0.6)',
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
}
