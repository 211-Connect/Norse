import assert from 'node:assert/strict';
import test from 'node:test';

import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Window } from 'happy-dom';

import { CategoriesComponent } from '../src/app/(app)/features/resource/components/resource-components/categories';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
import { AppConfig } from '../src/types/appConfig';

test('clamped card chips measure once per chip list, not on every render', async () => {
  const win = new Window();
  let observed = 0;
  class FakeResizeObserver {
    constructor(private readonly measure: () => void) {}
    observe() {
      observed += 1;
      this.measure();
    }
    disconnect() {}
  }
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    ResizeObserver: FakeResizeObserver,
  });
  Object.defineProperty(win.HTMLElement.prototype, 'scrollHeight', {
    get: () => 100,
  });
  Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', {
    get: () => 56,
  });
  const appConfig = {
    featureFlags: {},
    resource: {},
  } as unknown as AppConfig;
  const host = win.document.createElement('div');
  const root = createRoot(host as unknown as Element);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  const render = async (categories: { code: string; name: string }[]) => {
    flushSync(() =>
      root.render(
        createElement(
          appConfigContext.Provider,
          { value: appConfig },
          createElement(CategoriesComponent, {
            resource: { categories },
            grouped: true,
            clampRows: true,
          }),
        ),
      ),
    );
    await settle();
  };
  const categories = [{ code: 'BD-1800', name: 'Food Pantries' }];

  await render([...categories]);
  await render([...categories]);
  await render([...categories]);
  assert.equal(observed, 1);
  assert.ok(host.querySelector('[data-testid="categories-see-more"]'));

  await render([...categories, { code: 'BH-1800', name: 'Shelter' }]);
  assert.equal(observed, 2);
  root.unmount();
});
