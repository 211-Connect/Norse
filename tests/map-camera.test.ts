import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, beforeEach, mock, test } from 'node:test';

import { Window } from 'happy-dom';

process.env.NEXT_PUBLIC_MAPLIBRE_STYLE_URL = 'https://tiles.test/style.json';

mock.timers.enable({ apis: ['setTimeout'] });

const win = new Window({ url: 'https://tenant.test/' });
const frames: (() => void)[] = [];
const resizeObservers = new Set<() => void>();
class FakeResizeObserver {
  constructor(private run: () => void) {}
  observe() {
    resizeObservers.add(this.run);
  }
  disconnect() {
    resizeObservers.delete(this.run);
  }
}
win.setTimeout = ((run: () => void, ms?: number) =>
  setTimeout(run, ms)) as unknown as typeof win.setTimeout;
win.clearTimeout = ((timer: ReturnType<typeof setTimeout>) =>
  clearTimeout(timer)) as unknown as typeof win.clearTimeout;
Object.assign(globalThis, {
  window: win,
  document: win.document,
  Event: win.Event,
  HTMLElement: win.HTMLElement,
  ResizeObserver: FakeResizeObserver,
  requestAnimationFrame: (run: () => void) => frames.push(run),
  cancelAnimationFrame: () => {},
  queueMicrotask: (run: () => void) => run(),
  IS_REACT_ACT_ENVIRONMENT: true,
});

const SIZE = 800;
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', {
  configurable: true,
  get: () => SIZE,
});
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', {
  configurable: true,
  get: () => SIZE,
});
const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
  x: left,
  y: top,
});
win.HTMLElement.prototype.getBoundingClientRect = function () {
  return (
    this.classList.contains('maplibregl-popup')
      ? rect(200, 300, 400, 200)
      : rect(0, 0, SIZE, SIZE)
  ) as ReturnType<
    InstanceType<typeof win.HTMLElement>['getBoundingClientRect']
  >;
};

type LngLat = [number, number];
type Handler = (event: any) => void;

let calls: string[] = [];
let maps: FakeMap[] = [];
const round = (value: number) => Math.round(value * 100) / 100;
const place = (value: any): LngLat =>
  Array.isArray(value) ? [value[0], value[1]] : [value.lng, value.lat];
const show = (value: any) => place(value).map(round).join(',');

class FakeBounds {
  private corners: LngLat[] = [];
  constructor(...corners: LngLat[]) {
    corners.forEach((corner) => this.extend(corner));
  }
  extend(point: LngLat) {
    this.corners.push(place(point));
    return this;
  }
  isEmpty() {
    return this.corners.length === 0;
  }
  box() {
    const lngs = this.corners.map(([lng]) => lng);
    const lats = this.corners.map(([, lat]) => lat);
    return [
      Math.min(...lngs),
      Math.min(...lats),
      Math.max(...lngs),
      Math.max(...lats),
    ];
  }
  middle(): LngLat {
    const [west, south, east, north] = this.box();
    return [(west + east) / 2, (south + north) / 2];
  }
}
const showBox = (bounds: FakeBounds) => bounds.box().map(round).join(',');

class FakeMap {
  style: object | null = {};
  private handlers: Record<string, Set<Handler>> = {};
  private center: LngLat = [0, 0];
  private zoom = 7;
  private layers = new Set<string>();
  private sources = new Set<string>();
  private container: any;
  constructor(options: { container: any }) {
    this.container = options.container;
    maps.push(this);
  }
  on(type: string, handler: Handler) {
    (this.handlers[type] ??= new Set()).add(handler);
  }
  once(type: string, handler: Handler) {
    const run: Handler = (event) => {
      this.off(type, run);
      handler(event);
    };
    this.on(type, run);
  }
  off(type: string, handler: Handler) {
    this.handlers[type]?.delete(handler);
  }
  fire(type: string, event: object = {}) {
    [...(this.handlers[type] ?? [])].forEach((handler) => handler(event));
  }
  addControl() {}
  getContainer() {
    return this.container;
  }
  getCenter() {
    const [lng, lat] = this.center;
    return { lng, lat };
  }
  getZoom() {
    return this.zoom;
  }
  getBounds() {
    const [lng, lat] = this.center;
    return {
      getWest: () => lng - 1,
      getSouth: () => lat - 1,
      getEast: () => lng + 1,
      getNorth: () => lat + 1,
    };
  }
  project(point: any) {
    const [lng, lat] = place(point);
    return {
      x: SIZE / 2 + (lng - this.center[0]) * 100,
      y: SIZE / 2 - (lat - this.center[1]) * 100,
    };
  }
  cameraForBounds(bounds: FakeBounds, options: { maxZoom?: number }) {
    const [lng, lat] = bounds.middle();
    return { center: { lng, lat }, zoom: options.maxZoom ?? 10 };
  }
  fitBounds(bounds: FakeBounds, options: any) {
    calls.push(
      `fitBounds ${showBox(bounds)} max=${options.maxZoom ?? '-'} animate=${options.animate} padding=${JSON.stringify(options.padding)}`,
    );
    const camera = this.cameraForBounds(bounds, options);
    this.moveTo(camera.center, camera.zoom);
  }
  easeTo(options: any, eventData: object = {}) {
    calls.push(
      `easeTo ${show(options.center)} zoom=${options.zoom ?? '-'}${options.offset ? ` offset=${options.offset.map(round).join(',')}` : ''}`,
    );
    this.moveTo(options.center, options.zoom ?? this.zoom, eventData);
  }
  jumpTo(options: any) {
    calls.push(`jumpTo ${show(options.center)} zoom=${options.zoom}`);
    this.moveTo(options.center, options.zoom);
  }
  moveTo(center: any, zoom: number, eventData: object = {}) {
    this.center = place(center);
    this.zoom = zoom;
    this.fire('movestart', eventData);
    this.fire('moveend', eventData);
  }
  zoomIn(_: object, eventData: object) {
    calls.push('zoomIn');
    this.moveTo(this.center, this.zoom + 1, eventData);
  }
  zoomOut(_: object, eventData: object) {
    calls.push('zoomOut');
    this.moveTo(this.center, this.zoom - 1, eventData);
  }
  isStyleLoaded() {
    return true;
  }
  loaded() {
    return true;
  }
  isMoving() {
    return false;
  }
  addSource(id: string) {
    this.sources.add(id);
  }
  getSource(id: string) {
    return this.sources.has(id) ? {} : undefined;
  }
  removeSource(id: string) {
    this.sources.delete(id);
  }
  addLayer({ id }: { id: string }) {
    this.layers.add(id);
  }
  getLayer(id: string) {
    return this.layers.has(id) ? {} : undefined;
  }
  drawn() {
    return [...this.layers];
  }
  removeLayer(id: string) {
    this.layers.delete(id);
  }
  setStyle() {}
  remove() {}
}

class FakePopup {
  private handlers: Handler[] = [];
  private element = win.document.createElement('div');
  private open = false;
  private lngLat: LngLat = [0, 0];
  constructor() {
    this.element.classList.add('maplibregl-popup');
  }
  setLngLat(point: LngLat) {
    this.lngLat = place(point);
    return this;
  }
  getLngLat() {
    return { lng: this.lngLat[0], lat: this.lngLat[1] };
  }
  setDOMContent(content: any) {
    this.element.appendChild(content);
    return this;
  }
  addTo(map: FakeMap) {
    this.open = true;
    map.getContainer().appendChild(this.element);
    return this;
  }
  remove() {
    if (!this.open) return this;
    this.open = false;
    this.element.remove();
    this.handlers.forEach((handler) => handler({}));
    return this;
  }
  isOpen() {
    return this.open;
  }
  getElement() {
    return this.element;
  }
  on(_: string, handler: Handler) {
    this.handlers.push(handler);
  }
}

class FakeMarker {
  private element: any;
  constructor(options?: { element?: any }) {
    this.element = options?.element ?? win.document.createElement('div');
  }
  setLngLat() {
    return this;
  }
  addTo() {
    return this;
  }
  getElement() {
    return this.element;
  }
  remove() {}
}

const load = createRequire(import.meta.filename);
const replace = (specifier: string, exports: object) => {
  const id = load.resolve(specifier);
  load.cache[id] = {
    id,
    filename: id,
    loaded: true,
    exports,
  } as unknown as NodeJS.Module;
};

const maplibre = {
  Map: FakeMap,
  Marker: FakeMarker,
  Popup: FakePopup,
  LngLatBounds: FakeBounds,
  Point: class {},
  AttributionControl: class {},
  addProtocol: () => {},
};
replace('maplibre-gl', { __esModule: true, default: maplibre, ...maplibre });
replace('maplibre-gl/dist/maplibre-gl.css', {});
replace('pmtiles', {
  Protocol: class {
    tile = () => {};
  },
});
replace('react-i18next', {
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) =>
      typeof fallback === 'string' ? fallback : key,
  }),
});

const MAP_DIR = '../src/app/(app)/shared/components/map';

let pinClick: (placeKey: string, coordinates: LngLat) => void = () => {};
replace(`${MAP_DIR}/maplibre/points-layer`, {
  bindPointEvents: (_: unknown, onClick: typeof pinClick) => {
    pinClick = onClick;
    return () => {};
  },
  describeShownPoints: () => ({ places: 0, counts: 0 }),
  getLowestPointsLayerId: () => undefined,
  removePointsLayer: () => {},
  setPointsData: () => {},
  setLinkedPlace: () => {},
  setSelectedPlace: () => {},
  pointAt: () => false,
});

const { createElement, act } = load('react') as typeof import('react');
const { createRoot } = load(
  'react-dom/client',
) as typeof import('react-dom/client');
const { createStore, Provider } = load('jotai') as typeof import('jotai');
const { Map } = load(
  `${MAP_DIR}/maplibre/map`,
) as typeof import('../src/app/(app)/shared/components/map/maplibre/map');
const link = load(
  '../src/app/(app)/shared/store/map-link',
) as typeof import('../src/app/(app)/shared/store/map-link');
const { toPlaceKey } = load(
  `${MAP_DIR}/map-shared`,
) as typeof import('../src/app/(app)/shared/components/map/map-shared');
const { forgetCamera } = load(
  `${MAP_DIR}/maplibre/kept-camera`,
) as typeof import('../src/app/(app)/shared/components/map/maplibre/kept-camera');

const A: LngLat = [-120, 46];
const B: LngLat = [-119, 47];
const HOME: LngLat = [-121, 45];
const point = (id: string, coordinates: LngLat) => ({
  id,
  coordinates,
  label: `Service ${id}`,
});
const points = [point('a', A), point('b', B)];
const square = (size: number) => ({
  type: 'Polygon' as const,
  coordinates: [
    [
      [-120, 46],
      [-120 + size, 46],
      [-120 + size, 46 + size],
      [-120, 46],
    ],
  ],
});

const unmounts: (() => void)[] = [];
beforeEach(() => {
  unmounts.splice(0).forEach((unmount) => unmount());
  forgetCamera();
  frames.length = 0;
  calls = [];
  maps = [];
});
after(() => unmounts.splice(0).forEach((unmount) => unmount()));

type Props = Parameters<typeof Map>[0];

const mount = (props: Partial<Props>) => {
  const store = createStore();
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  let current: Props = { markers: points, ...props };
  const render = (next: Partial<Props> = {}) => {
    current = { ...current, ...next };
    act(() =>
      root.render(
        createElement(Provider, { store }, createElement(Map, current)),
      ),
    );
  };
  render();
  const unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  unmounts.push(unmount);
  const find = (testId: string) =>
    host.querySelector(`[data-testid="${testId}"]`) as any;
  return {
    render,
    store,
    find,
    host,
    load: () => act(() => maps.at(-1)!.fire('load')),
    act: (run: () => void) => act(run),
    wait: (ms: number) => act(() => mock.timers.tick(ms)),
    seen: () => calls.splice(0),
  };
};

const PADDING = JSON.stringify({ top: 72, bottom: 72, left: 72, right: 72 });
const fit = (box: string, animate = false) =>
  `fitBounds ${box} max=15 animate=${animate} padding=${PADDING}`;

const gated = {
  frameKey: 'search-1',
  frameReady: true,
  points,
  framePoints: [A, B],
  isV2: true,
};

test('first frame holds the top results, and the person when known', () => {
  const view = mount(gated);
  view.load();
  assert.deepEqual(view.seen(), [fit('-120,46,-119,47')]);

  mount({ ...gated, frameKey: 'search-2', framePerson: HOME }).load();
  assert.deepEqual(calls.splice(0), [fit('-121,45,-119,47')]);
});

test('the view waits for a late area outline, then moves once', () => {
  const view = mount({ ...gated, awaitSearchArea: true });
  view.load();
  assert.deepEqual(view.seen(), []);
  view.render({ awaitSearchArea: false, searchArea: square(3) });
  assert.deepEqual(view.seen(), [fit('-120,46,-117,49')]);
  assert.equal(view.find('search-map').dataset.searchArea, 'shown');
});

test('results that never come still give a view after the wait', () => {
  const view = mount({ ...gated, frameReady: false });
  view.load();
  assert.deepEqual(view.seen(), []);
  view.wait(4000);
  assert.deepEqual(view.seen(), [fit('-120,46,-119,47')]);
});

test('a card opened in the list moves the map, and closing it moves back', () => {
  const view = mount(gated);
  view.load();
  view.seen();
  view.act(() => view.store.set(link.openCardIdAtom, 'a'));
  assert.deepEqual(view.seen(), ['easeTo -120,46 zoom=15']);
  view.act(() => view.store.set(link.openCardIdAtom, null));
  assert.deepEqual(view.seen(), ['easeTo -119.5,46.5 zoom=15']);
});

test('after a person pans, closing the card leaves the map where it is', () => {
  const view = mount(gated);
  view.load();
  view.act(() => view.store.set(link.openCardIdAtom, 'a'));
  view.seen();
  view.act(() => maps[0].moveTo([-100, 40], 9, { originalEvent: {} }));
  view.act(() => view.store.set(link.openCardIdAtom, null));
  assert.deepEqual(view.seen(), []);
});

test('Recenter shows once a person moved away, and returns to the frame', async () => {
  const view = mount(gated);
  view.load();
  view.seen();
  assert.equal(view.find('map-recenter'), null);
  await act(async () => {
    view.find('search-map').dispatchEvent(new win.Event('pointerdown'));
    maps[0].moveTo([-100, 40], 9, { originalEvent: {} });
  });
  view.act(() => view.find('map-recenter').click());
  assert.deepEqual(view.seen(), [fit('-120,46,-119,47', true)]);
});

test('a retried map frames the results again', () => {
  const view = mount(gated);
  view.seen();
  view.act(() =>
    maps[0].fire('error', { error: { message: 'WebGL context lost' } }),
  );
  view.act(() => view.host.querySelector('button')!.click());
  view.load();
  assert.equal(maps.length, 2);
  assert.deepEqual(view.seen(), [fit('-120,46,-119,47')]);
});

test('a map with no frame key fits its markers, and new markers refit it', () => {
  const view = mount({ markers: points, isV2: true });
  view.load();
  assert.deepEqual(view.seen(), [fit('-120,46,-119,47')]);
  view.render({ markers: [points[0]] });
  assert.deepEqual(view.seen(), [fit('-120,46,-120,46')]);
});

const card = (cardId: string, onLeave: () => void) =>
  createElement('button', { 'data-testid': 'card', onClick: onLeave }, cardId);

const tap = (view: ReturnType<typeof mount>, coordinates: LngLat) =>
  view.act(() => pinClick(toPlaceKey(coordinates), coordinates));

test('a tapped pin opens its card, a second tap or a pan closes it', () => {
  const view = mount({ ...gated, renderPinCard: card });
  view.load();
  view.seen();
  tap(view, A);
  assert.equal(view.find('card').textContent, 'a');
  tap(view, A);
  assert.equal(view.find('card'), null);
  tap(view, A);
  view.act(() => maps[0].moveTo([-100, 40], 9, { originalEvent: {} }));
  assert.equal(view.find('card'), null);
  assert.deepEqual(view.seen(), []);
});

test('the map moves a pin clear of its own card', () => {
  const view = mount({ ...gated, renderPinCard: card });
  view.load();
  view.seen();
  tap(view, A);
  view.act(() => resizeObservers.forEach((run) => run()));
  assert.deepEqual(view.seen(), ['easeTo -120,46 zoom=- offset=0,-250']);
});

test('leaving through the card keeps the view for the next map', () => {
  const view = mount({ ...gated, renderPinCard: card });
  view.load();
  tap(view, A);
  view.act(() => maps[0].fire('moveend'));
  view.act(() => view.find('card').click());
  view.seen();
  mount(gated).load();
  assert.deepEqual(calls.splice(0), [
    fit('-120,46,-119,47'),
    'jumpTo -119.5,46.5 zoom=15',
  ]);
});

test('a map with no markers draws its service area and fits it', () => {
  const view = mount({ markers: [], serviceArea: square(2), isV2: true });
  view.load();
  const area = fit('-120,46,-118,48').replace('max=15', 'max=-');
  assert.deepEqual(view.seen(), [area, area]);
  assert.deepEqual(maps[0].drawn(), [
    'service-area-fill',
    'service-area-outline',
  ]);
});

test('outlines draw the reach under the area, and go when the area goes', () => {
  const view = mount({
    ...gated,
    searchArea: square(1),
    searchReach: square(2),
  });
  view.load();
  const attributes = () =>
    ['searchArea', 'searchRadius', 'searchReach'].map(
      (name) => view.find('search-map').dataset[name],
    );
  assert.deepEqual(maps[0].drawn(), [
    'search-reach-fill',
    'search-reach-outline',
    'search-area-fill',
    'search-area-outline',
  ]);
  assert.deepEqual(attributes(), ['shown', undefined, 'shown']);
  view.render({ searchAreaKind: 'radius', searchReach: undefined });
  assert.deepEqual(attributes(), [undefined, 'shown', undefined]);
  view.render({ searchArea: undefined });
  assert.deepEqual(maps[0].drawn(), []);
  assert.deepEqual(attributes(), [undefined, undefined, undefined]);
});
