import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';

import { Window } from 'happy-dom';

const load = createRequire(import.meta.filename);
const SHARED = '../src/app/(app)/shared';
const SEARCH = `${SHARED}/components/search`;
const V2 = '../src/app/(app)/features/search/v2';
const replace = (specifier: string, exports: object) => {
  const id = load.resolve(specifier);
  load.cache[id] = {
    id,
    filename: id,
    loaded: true,
    exports,
  } as unknown as NodeJS.Module;
};

const SPRINGFIELD = {
  type: 'coordinates',
  address: 'Springfield, Illinois',
  coordinates: [-89.65, 39.78],
  place_type: ['place'],
};
const JOLIET = {
  type: 'coordinates',
  address: 'Joliet, Illinois',
  coordinates: [-88.08, 41.52],
  place_type: ['place'],
};
const TOWNS = [SPRINGFIELD, JOLIET];

let address = '';
let requireLocation = false;
let written: Record<string, unknown>[] = [];
let searches: unknown[] = [];
const noRouter = {};
const appConfig = {
  search: {},
  featureFlags: {},
  brand: { theme: {} },
};

replace('next/font/google', { Open_Sans: () => ({ variable: '' }) });
replace('next/navigation', {
  useSearchParams: () => new URLSearchParams(address),
  usePathname: () => '/en/search',
  useRouter: () => noRouter,
});
const t = (key: string, fallback?: unknown) =>
  typeof fallback === 'string' ? fallback : key;
const i18n = { language: 'en' };
replace('react-i18next', { useTranslation: () => ({ t, i18n }) });
replace(`${SHARED}/hooks/use-flag`, { useFlag: () => requireLocation });
replace(`${SHARED}/hooks/use-app-config`, { useAppConfig: () => appConfig });
replace(`${SHARED}/hooks/use-search-location-payload`, {
  useSearchLocationPayload: () => () => Promise.resolve({}),
});
replace(`${SHARED}/hooks/api/use-locations`, {
  firstPlaceIndex: () => 0,
  useLocations: (typed: string) => {
    const { useMemo } = load('react') as typeof import('react');
    return useMemo(() => {
      const data = TOWNS.filter(
        (town) =>
          typed && town.address.toLowerCase().startsWith(typed.toLowerCase()),
      );
      return {
        data,
        options: data.map((town) => ({ value: town.address })),
        additionalLocations: [],
        isFetching: false,
        everywhereIsFirst: false,
      };
    }, [typed]);
  },
});
replace(`${V2}/use-v2-search`, {
  useV2Search: () => ({ data: undefined, isFetching: false }),
  useV2Navigate: () => ({
    write: (changes: Record<string, unknown>) => written.push(changes),
    toResults: () => undefined,
  }),
});
replace(`${V2}/use-track-v2-search`, {
  useTrackV2Search: () => () => Promise.resolve(),
});
replace('../src/app/(app)/features/search/hooks/useNavigateAiSearch', {
  useNavigateAiSearch: () => (search: unknown) => {
    searches.push(search);
    return true;
  },
});
replace(`${SEARCH}/use-need-suggestions`, {
  useNeedSuggestions: () => ({
    comboboxProps: {},
    list: null,
    dismiss: () => undefined,
  }),
});

const win = new Window({ url: 'https://tenant.test/en/search?query=food' });
Object.assign(globalThis, {
  window: win,
  document: win.document,
  HTMLElement: win.HTMLElement,
  HTMLInputElement: win.HTMLInputElement,
  Element: win.Element,
  Node: win.Node,
  Event: win.Event,
  ResizeObserver: win.ResizeObserver,
  MutationObserver: win.MutationObserver,
  getComputedStyle: win.getComputedStyle.bind(win),
  requestAnimationFrame: win.requestAnimationFrame.bind(win),
  cancelAnimationFrame: win.cancelAnimationFrame.bind(win),
  IS_REACT_ACT_ENVIRONMENT: true,
});

const { act, createElement } = load('react') as typeof import('react');
const { createRoot } = load(
  'react-dom/client',
) as typeof import('react-dom/client');
const { Provider, createStore } = load('jotai') as typeof import('jotai');
const { DEFAULT_SEARCH_STATE, searchAtom } = load(
  `${SHARED}/store/search`,
) as typeof import('../src/app/(app)/shared/store/search');
const {
  HEADER_ID,
  LOCATION_INPUT_ID,
  SEARCH_CONTAINER_ID,
  SEARCH_INPUT_ID,
  SEARCH_STUCK_ATTRIBUTE,
} = load(
  `${SHARED}/lib/constants`,
) as typeof import('../src/app/(app)/shared/lib/constants');
const { HEADER_LEAVING_ATTRIBUTE, HEADER_SHRINK_VAR } = load(
  `${SHARED}/lib/tablet-header`,
) as typeof import('../src/app/(app)/shared/lib/tablet-header');
const { MainSearchLayoutContextProvider } = load(
  `${SEARCH}/main-search-layout/main-search-layout-context`,
) as typeof import('../src/app/(app)/shared/components/search/main-search-layout/main-search-layout-context');
const { SearchInlineBox } = load(
  `${SEARCH}/search-inline-box`,
) as typeof import('../src/app/(app)/shared/components/search/search-inline-box');

const SETTLE_MS = 700;
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, SETTLE_MS));
  });

let unmount = () => undefined as void;
afterEach(() => {
  unmount();
  unmount = () => undefined;
  address = '';
  requireLocation = false;
  written = [];
  searches = [];
});

const inSpringfield = {
  searchLocation: SPRINGFIELD.address,
  prevSearchLocation: SPRINGFIELD.address,
  searchCoordinates: SPRINGFIELD.coordinates,
};

async function mount(place: Partial<typeof DEFAULT_SEARCH_STATE> = {}) {
  const store = createStore();
  store.set(searchAtom, {
    ...DEFAULT_SEARCH_STATE,
    query: 'food',
    searchTerm: 'food',
    ...place,
  });
  const page = win.document.createElement('div');
  const outside = win.document.createElement('p');
  win.document.body.append(page, outside);
  const root = createRoot(page as unknown as HTMLElement);
  await act(async () =>
    root.render(
      createElement(
        Provider,
        { store },
        createElement(
          MainSearchLayoutContextProvider,
          null,
          createElement(SearchInlineBox),
        ),
      ),
    ),
  );
  unmount = () => {
    act(() => root.unmount());
    page.remove();
    outside.remove();
  };
  const field = () =>
    win.document.getElementById(LOCATION_INPUT_ID) as unknown as InstanceType<
      typeof win.HTMLInputElement
    > | null;
  const placeButton = () =>
    page.querySelector('[data-testid="search-serving-sentence"] button');
  const isOpen = () => field() !== null;
  return {
    isOpen,
    placeButton,
    outside,
    text: () => page.textContent ?? '',
    place: () => store.get(searchAtom).searchLocation,
    coordinates: () => store.get(searchAtom).searchCoordinates,
    open: async () => {
      await act(async () => (placeButton() as unknown as HTMLElement).click());
      await settle();
      assert.equal(isOpen(), true, 'the place field is open');
    },
    key: async (key: string) => {
      await act(async () => {
        field()?.dispatchEvent(
          new win.KeyboardEvent('keydown', {
            key,
            bubbles: true,
            cancelable: true,
          }),
        );
      });
    },
    type: async (typed: string) => {
      const input = field()!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          win.HTMLInputElement.prototype,
          'value',
        )!.set!.call(input, typed);
        input.dispatchEvent(new win.Event('input', { bubbles: true }));
      });
    },
    pressSearch: async () => {
      const button = page.querySelector(
        '[data-testid="results-search-submit"]',
      )!;
      await act(async () => {
        button.dispatchEvent(
          new win.PointerEvent('pointerdown', { bubbles: true }),
        );
      });
      await act(async () => {
        button
          .closest('form')!
          .dispatchEvent(
            new win.Event('submit', { bubbles: true, cancelable: true }),
          );
      });
    },
  };
}

test('Escape on a half typed town puts the old place back and closes the field', async () => {
  const box = await mount(inSpringfield);
  await box.open();
  await box.key('x');
  assert.equal(box.place(), 'x');

  await box.key('Escape');
  await settle();

  assert.equal(box.isOpen(), false);
  assert.equal(box.place(), SPRINGFIELD.address);
  assert.deepEqual(box.coordinates(), SPRINGFIELD.coordinates);
  assert.match(box.placeButton()!.textContent!, /Springfield/);
  assert.equal(searches.length, 0);
});

test('a press elsewhere on the page puts the old place back and closes the field', async () => {
  const box = await mount(inSpringfield);
  await box.open();
  await box.key('x');

  await act(async () => {
    box.outside.dispatchEvent(
      new win.PointerEvent('pointerdown', { bubbles: true }),
    );
  });
  await settle();

  assert.equal(box.isOpen(), false);
  assert.equal(box.place(), SPRINGFIELD.address);
  assert.deepEqual(box.coordinates(), SPRINGFIELD.coordinates);
  assert.equal(searches.length, 0);
});

test('an unknown town asks for a place from the list, and Escape puts the old place back', async () => {
  const box = await mount(inSpringfield);
  await box.open();
  await box.key('x');
  await box.type('xyzzy');
  await settle();
  await box.key('Enter');
  await settle();

  assert.equal(searches.length, 0);
  assert.match(box.text(), /search\.place_not_found/);
  assert.equal(box.isOpen(), true);

  await box.key('Escape');
  await settle();

  assert.equal(box.isOpen(), false);
  assert.equal(box.place(), SPRINGFIELD.address);
  assert.doesNotMatch(box.text(), /search\.place_not_found/);
});

test('a picked town closes the field and starts one search', async () => {
  const box = await mount(inSpringfield);
  await box.open();
  await box.key('J');
  await box.type('Joliet');
  await settle();
  await box.key('Enter');
  await settle();

  assert.equal(box.isOpen(), false);
  assert.equal(box.place(), JOLIET.address);
  assert.equal(searches.length, 1);
});

test('Enter on an empty place takes the place out of the address and closes the field', async () => {
  address = `query=food&location=${SPRINGFIELD.address}`;
  const box = await mount(inSpringfield);
  await box.open();
  await box.key('Backspace');
  written = [];
  await box.key('Enter');
  await settle();

  assert.equal(box.isOpen(), false);
  assert.equal(written.length, 1);
  assert.equal(written[0].location, null);
});

test('Enter on an empty place asks for one on a site that requires a place', async () => {
  requireLocation = true;
  address = `query=food&location=${SPRINGFIELD.address}`;
  const box = await mount(inSpringfield);
  await box.open();
  await box.key('Backspace');
  written = [];
  await box.key('Enter');
  await settle();

  assert.equal(box.isOpen(), true);
  assert.match(box.text(), /Add your location to continue/);
  assert.equal(written.length, 0);
  assert.equal(searches.length, 0);
});

test('the same town picked again closes the field and starts a search', async () => {
  const box = await mount(inSpringfield);
  await box.open();
  await box.type('Springfield');
  await settle();
  await box.pressSearch();
  await settle();

  assert.equal(box.isOpen(), false);
  assert.equal(box.place(), SPRINGFIELD.address);
  assert.equal(searches.length, 1);
});

test('the search button pressed on a half typed town takes the first town and searches once', async () => {
  const box = await mount(inSpringfield);
  await box.open();
  await box.key('J');
  await box.type('Jol');
  await box.pressSearch();
  assert.equal(searches.length, 0);
  await settle();

  assert.equal(box.isOpen(), false);
  assert.equal(box.place(), JOLIET.address);
  assert.equal(searches.length, 1);
});

test('a search with no place opens the place field on a site that requires one', async () => {
  requireLocation = true;
  const box = await mount();
  await box.pressSearch();
  await settle();

  assert.equal(box.isOpen(), true);
  assert.equal(win.document.activeElement?.id, LOCATION_INPUT_ID);
  assert.match(box.text(), /Add your location to continue/);
  assert.equal(searches.length, 0);
});

test('a search with no place starts at once on a site that requires none', async () => {
  const box = await mount();
  await box.pressSearch();
  await settle();

  assert.equal(box.isOpen(), false);
  assert.equal(searches.length, 1);
  assert.ok(win.document.getElementById(SEARCH_INPUT_ID));
});

const HEADER_PX = 60;
const html = win.document.documentElement;
const stickyBar = () =>
  win.document.querySelector<InstanceType<typeof win.HTMLElement>>(
    '[data-testid="search-sticky-bar"]',
  );
const hasStickyBar = () => stickyBar() !== null;

async function mountUnderHeader(width: number) {
  win.happyDOM.setViewport({ width, height: 800 });
  const header = win.document.createElement('header');
  header.id = HEADER_ID;
  Object.defineProperty(header, 'offsetHeight', { value: HEADER_PX });
  header.getBoundingClientRect = () => new win.DOMRect(0, 0, width, HEADER_PX);
  const list = win.document.createElement('div');
  list.id = SEARCH_CONTAINER_ID;
  win.document.body.append(header, list);
  const box = await mount();
  const unmountBox = unmount;
  unmount = () => {
    unmountBox();
    header.remove();
    list.remove();
    win.scrollTo(0, 0);
  };
  const form = win.document.querySelector('form')!;
  const scroll = (move: () => void) =>
    act(async () => {
      move();
      win.document.dispatchEvent(new win.Event('scroll'));
    });
  return {
    ...box,
    scrollFormTo: (top: number) =>
      scroll(() => {
        const rect = new win.DOMRect(0, top, width, 36);
        form.getBoundingClientRect = () => rect;
        form.getClientRects = () => [rect] as never;
      }),
    scrollPageTo: (top: number) => scroll(() => win.scrollTo(0, top)),
    scrollListTo: (top: number) =>
      scroll(() => {
        list.scrollTop = top;
      }),
  };
}

test('the small bar stands under the header while the box is scrolled past', async () => {
  const box = await mountUnderHeader(390);
  await box.scrollFormTo(200);
  assert.equal(hasStickyBar(), false);
  assert.equal(html.style.scrollPaddingTop, '');

  await box.scrollFormTo(-10);
  assert.equal(stickyBar()?.style.top, `${HEADER_PX}px`);
  assert.match(stickyBar()!.textContent, /food/);
  assert.match(html.style.scrollPaddingTop, /60px \+ 1\.5rem/);

  await box.scrollFormTo(200);
  assert.equal(hasStickyBar(), false);
  assert.equal(html.style.scrollPaddingTop, '');
});

test('the small bar comes 6 px earlier on a phone than on a tablet', async () => {
  const phone = await mountUnderHeader(390);
  await phone.scrollFormTo(HEADER_PX + 3);
  assert.equal(hasStickyBar(), true);
  unmount();

  const tablet = await mountUnderHeader(834);
  await tablet.scrollFormTo(HEADER_PX + 3);
  assert.equal(hasStickyBar(), false);
  await tablet.scrollFormTo(HEADER_PX - 1);
  assert.equal(hasStickyBar(), true);
});

test('a press on the small bar goes back to the top and into the search field', async () => {
  const box = await mountUnderHeader(390);
  await box.scrollPageTo(500);
  await box.scrollFormTo(-10);

  await act(async () => stickyBar()!.querySelector('button')!.click());

  assert.equal(win.scrollY, 0);
  assert.equal(win.document.activeElement?.id, SEARCH_INPUT_ID);
});

test('the page is marked as scrolled only where the page itself scrolls', async () => {
  const phone = await mountUnderHeader(390);
  assert.equal(html.hasAttribute(SEARCH_STUCK_ATTRIBUTE), false);
  await phone.scrollPageTo(5);
  assert.equal(html.hasAttribute(SEARCH_STUCK_ATTRIBUTE), true);
  unmount();

  const computer = await mountUnderHeader(1440);
  await computer.scrollPageTo(5);
  assert.equal(html.hasAttribute(SEARCH_STUCK_ATTRIBUTE), false);
});

test('on a sideways tablet the header leaves with the list', async () => {
  const sideways = await mountUnderHeader(1100);
  await sideways.scrollListTo(25);
  assert.equal(html.style.getPropertyValue(HEADER_SHRINK_VAR), '25px');
  assert.equal(html.hasAttribute(HEADER_LEAVING_ATTRIBUTE), true);
  await sideways.scrollListTo(900);
  assert.equal(html.style.getPropertyValue(HEADER_SHRINK_VAR), '60px');
  await sideways.scrollListTo(0);
  assert.equal(html.hasAttribute(HEADER_LEAVING_ATTRIBUTE), false);
  unmount();

  const computer = await mountUnderHeader(1440);
  await computer.scrollListTo(25);
  assert.equal(html.style.getPropertyValue(HEADER_SHRINK_VAR), '0px');
});

test('the page keeps no scroll marks after the box is gone', async () => {
  const box = await mountUnderHeader(1100);
  await box.scrollFormTo(-10);
  await box.scrollListTo(25);
  assert.equal(html.style.scrollPaddingBottom, '5rem');
  unmount();
  unmount = () => undefined;

  assert.equal(html.hasAttribute(SEARCH_STUCK_ATTRIBUTE), false);
  assert.equal(html.hasAttribute(HEADER_LEAVING_ATTRIBUTE), false);
  assert.equal(html.style.getPropertyValue(HEADER_SHRINK_VAR), '');
  assert.equal(html.style.scrollPaddingTop, '');
  assert.equal(html.style.scrollPaddingBottom, '');
});
