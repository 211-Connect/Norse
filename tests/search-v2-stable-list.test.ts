import assert from 'node:assert/strict';
import test from 'node:test';

import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Window } from 'happy-dom';

import { useStableList } from '../src/app/(app)/features/search/v2/stable-list';

test('useStableList: the same param gives the same array across renders', () => {
  const win = new Window();
  Object.assign(globalThis, { window: win, document: win.document });
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const seen: string[][] = [];
  const Probe = ({ param, tick }: { param: string | null; tick: number }) => {
    seen.push(useStableList(param));
    return createElement('i', null, tick);
  };
  const root = createRoot(
    win.document.createElement('div') as unknown as Element,
  );
  flushSync(() => root.render(createElement(Probe, { param: 'a,b', tick: 1 })));
  flushSync(() => root.render(createElement(Probe, { param: 'a,b', tick: 2 })));
  flushSync(() => root.render(createElement(Probe, { param: 'a', tick: 3 })));
  assert.deepEqual(seen.at(-1), ['a']);
  assert.equal(seen[0], seen[1]);
  assert.notEqual(seen[1], seen.at(-1));
  root.unmount();
});
