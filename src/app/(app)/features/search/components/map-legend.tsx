import { Info, Loader2 } from 'lucide-react';
import { MAP_TAP_THROUGH_EVENT } from '@/app/(app)/shared/lib/constants';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  SEARCH_AREA_COLOR,
  SEARCH_AREA_FILL_OPACITY,
  searchRadiusColor,
  SEARCH_REACH_COLOR,
} from '@/app/(app)/shared/components/map/map-shared';
import { toCountOnSubtleColor } from '@/app/(app)/shared/components/map/maplibre/points-layer';
import { cn } from '@/app/(app)/shared/lib/utils';

function LegendPin({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 27 41"
      className={cn('h-4 w-[11px] shrink-0', className)}
      aria-hidden="true"
    >
      <path
        fill="currentColor"
        d="M13.5 0C6 0 0 6 0 13.5 0 23.5 13.5 41 13.5 41S27 23.5 27 13.5C27 6 21 0 13.5 0Z"
      />
      <circle cx="13.5" cy="13.5" r="5" fill="#fff" />
    </svg>
  );
}

/** As on the map: a location dot, larger than a result circle, with a white ring. */
function LegendDot({ className }: { className: string }) {
  return (
    <span
      className={cn(
        'size-3 shrink-0 rounded-full shadow-[0_0_0_1px_rgba(0,0,0,0.15)] ring-2 ring-white',
        className,
      )}
    />
  );
}

/** The location points the map shows, in the results' shape. */
export type MapLegendLocations = {
  /** The visitor's device, green. */
  user: boolean;
  /** The point searched from, yellow. */
  search: boolean;
  shape: 'dot' | 'pin';
};

/** As on the map: the primary halfway to white with a white ring. */
const PIN_DOT = 'bg-primary/50 ring-[1.5px] ring-white';
/**
 * A count on a light circle, as on the map: the primary, darkened only as far
 * as 3:1 needs. Read from the theme once mounted; the primary until then.
 */
function useCountOnSubtleColor() {
  const [color, setColor] = useState<string>();

  useEffect(() => {
    const [hue, saturation, lightness] = getComputedStyle(
      document.documentElement,
    )
      .getPropertyValue('--primary')
      .trim()
      .split(/\s+/);
    if (lightness) {
      setColor(
        toCountOnSubtleColor(`hsl(${hue}, ${saturation}, ${lightness})`),
      );
    }
  }, []);

  return color;
}

/** Wide enough for the numbered dot, so every label starts at the same place. */
function LegendSymbol({ children }: { children: ReactNode }) {
  return <span className="flex w-4 shrink-0 justify-center">{children}</span>;
}

export type MapLegendRows = {
  /** The map shows a location from the list's current page. */
  inList: boolean;
  /** The map shows a location outside it. */
  other: boolean;
  /** The map shows an address with several resources. */
  site: boolean;
};

/** As on the map: the area's outline over its faint fill. */
function LegendArea() {
  return (
    <span
      className="size-3 shrink-0 rounded-[3px] border-2"
      style={{
        borderColor: SEARCH_AREA_COLOR,
        backgroundColor: `color-mix(in srgb, ${SEARCH_AREA_COLOR} ${SEARCH_AREA_FILL_OPACITY * 100 * 2}%, transparent)`,
      }}
    />
  );
}

/** As on the map: the point search's radius, a dashed circle over a faint fill. */
function LegendRadius({ color }: { color: string }) {
  return (
    <span
      className="size-3 shrink-0 rounded-full border-2 border-dashed"
      style={{
        borderColor: color,
        backgroundColor: `color-mix(in srgb, ${color} 15%, transparent)`,
      }}
    />
  );
}

/** As on the map: the radius past the area, a lighter dashed outline. */
function LegendReach() {
  return (
    <span
      className="size-3 shrink-0 rounded-[3px] border-2 border-dashed"
      style={{
        borderColor: SEARCH_REACH_COLOR,
        backgroundColor: `color-mix(in srgb, ${SEARCH_REACH_COLOR} 15%, transparent)`,
      }}
    />
  );
}

const ROW = 'flex items-center gap-1.5';

const tappedPinUnder = (from: Element, x: number, y: number) =>
  !from.dispatchEvent(
    new CustomEvent(MAP_TAP_THROUGH_EVENT, {
      bubbles: true,
      cancelable: true,
      detail: { x, y },
    }),
  );

export function MapLegend({
  rows,
  locations,
  isLoadingPins,
  searchAreaName,
  searchReachMiles,
  className,
  searchRadiusMiles,
  v2,
}: {
  className?: string;
  v2: boolean;
  rows: MapLegendRows;
  /** The area the search is filtered to, outlined on the map; absent for a point search. */
  searchAreaName?: string;
  /** Miles past the area the search reaches, drawn as a lighter outline; absent for "Area only". */
  searchReachMiles?: number;
  /** Miles around the search point a point search reaches, outlined; absent for "Any". */
  searchRadiusMiles?: number;
  locations: MapLegendLocations;
  /** The rest of the search's circles are on their way: says so as the last row. */
  isLoadingPins: boolean;
}) {
  const { t } = useTranslation('page-search');
  const listId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const label = t('map_legend_label', { defaultValue: 'Map legend' });
  const countColor = useCountOnSubtleColor();

  return (
    <div
      data-map-control=""
      className={cn(
        'map-legend pointer-events-none absolute left-2 flex items-start gap-1 print:hidden',
        v2 ? 'bottom-2 flex-col-reverse' : 'top-2 flex-col',
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={({ currentTarget, clientX, clientY }) => {
          if (v2 && tappedPinUnder(currentTarget, clientX, clientY)) return;
          setIsOpen((open) => !open);
        }}
        className="bg-card/95 text-card-foreground hover:bg-accent focus-visible:ring-ring pointer-events-auto flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs shadow-sm transition-colors focus-visible:ring-2 focus-visible:outline-none lg:hidden"
      >
        {isLoadingPins ? (
          <Loader2 aria-hidden className="size-3.5 animate-spin" />
        ) : (
          <Info aria-hidden className="size-3.5" />
        )}
        {label}
      </button>
      <ul
        id={listId}
        data-testid="map-legend"
        aria-label={label}
        className={cn(
          'bg-card/95 text-card-foreground flex-col gap-1 rounded-md border px-2 py-1.5 text-xs shadow-sm',
          isOpen ? 'flex' : 'hidden lg:flex',
        )}
      >
        {searchAreaName && (
          <li className={ROW} data-testid="map-legend-area">
            <LegendSymbol>
              <LegendArea />
            </LegendSymbol>
            {t('map_legend_area', {
              name: searchAreaName,
              defaultValue: 'Search area: {{name}}',
            })}
          </li>
        )}
        {searchAreaName && searchReachMiles ? (
          <li className={ROW} data-testid="map-legend-reach">
            <LegendSymbol>
              <LegendReach />
            </LegendSymbol>
            {t('map_legend_reach', {
              name: searchAreaName,
              miles: searchReachMiles,
              defaultValue: 'Within {{miles}} mi of {{name}}',
            })}
          </li>
        ) : null}
        {locations.search && (
          <li className={ROW} data-testid="map-legend-search-location">
            <LegendSymbol>
              {locations.shape === 'dot' ? (
                <LegendDot className="bg-yellow-400" />
              ) : (
                <LegendPin className="text-yellow-500" />
              )}
            </LegendSymbol>
            {t('map_legend_search_location', {
              defaultValue: 'Search location',
            })}
          </li>
        )}
        {searchRadiusMiles ? (
          <li className={ROW} data-testid="map-legend-radius">
            <LegendSymbol>
              <LegendRadius color={searchRadiusColor(v2)} />
            </LegendSymbol>
            {t('map_legend_radius', {
              miles: searchRadiusMiles,
              defaultValue: 'Within {{miles}} miles',
            })}
          </li>
        ) : null}
        {locations.user && (
          <li className={ROW} data-testid="map-legend-user-location">
            <LegendSymbol>
              {locations.shape === 'dot' ? (
                <LegendDot className="bg-green-600" />
              ) : (
                <LegendPin className="text-green-600" />
              )}
            </LegendSymbol>
            {t('map_legend_user', { defaultValue: 'Your location' })}
          </li>
        )}
        {(rows.inList || rows.other) && (
          <li className={ROW} data-testid="map-legend-pin">
            <LegendSymbol>
              <span className="bg-primary/50 size-2.5 rounded-full ring-[1.5px] ring-white" />
            </LegendSymbol>
            {t('map_legend_pin', { defaultValue: 'Result' })}
          </li>
        )}
        {rows.site && (
          <li className={ROW}>
            <LegendSymbol>
              <span
                className={cn(
                  'text-primary flex size-4 items-center justify-center rounded-full text-[9px] leading-none font-bold',
                  PIN_DOT,
                )}
                style={countColor ? { color: countColor } : undefined}
              >
                2
              </span>
            </LegendSymbol>
            {t('map_legend_site', {
              defaultValue: 'Resources at one address (zoom in)',
            })}
          </li>
        )}
        {isLoadingPins && (
          <li
            role="status"
            data-testid="map-legend-loading"
            className={cn(
              ROW,
              'text-muted-foreground mt-0.5 border-t pt-1 first:mt-0 first:border-t-0 first:pt-0',
            )}
          >
            <LegendSymbol>
              <Loader2 aria-hidden className="size-3 animate-spin" />
            </LegendSymbol>
            {t('map_pins_loading', { defaultValue: 'Loading all locations…' })}
          </li>
        )}
      </ul>
    </div>
  );
}
