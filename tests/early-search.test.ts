import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';

import { earlySearchScript } from '../src/app/(app)/shared/lib/early-search';

type Handler = (event: object) => void;

function load() {
  const handlers = new Map<string, Handler>();
  const box = {
    value: 'food',
    matches: (selector: string) => selector === '[data-early-search]',
    closest: () => null,
  };
  const window: any = {
    addEventListener: (type: string, handler: Handler) =>
      handlers.set(type, handler),
    removeEventListener: (type: string) => handlers.delete(type),
  };
  vm.runInNewContext(earlySearchScript, {
    window,
  });
  const fire = (type: string, event: object) => {
    let prevented = false;
    handlers.get(type)?.({
      target: box,
      preventDefault: () => (prevented = true),
      ...event,
    });
    return prevented;
  };
  const take = () => ({ ...window.__earlySearch.take() });
  return { box, fire, take, handlers };
}

test('typed words and Enter are held, and Enter adds no line', () => {
  const page = load();
  page.box.value = 'rent help';
  page.fire('input', {});
  assert.equal(page.fire('keydown', { key: 'Enter' }), true);
  assert.deepEqual(page.take(), { typed: 'rent help', submit: true });
});

test('Enter on an untouched box holds no words', () => {
  const page = load();
  assert.equal(page.fire('keydown', { key: 'Enter' }), true);
  assert.deepEqual(page.take(), { typed: null, submit: true });
});

test('words without Enter are held and ask for no search', () => {
  const page = load();
  page.box.value = 'rent help';
  page.fire('input', {});
  assert.deepEqual(page.take(), { typed: 'rent help', submit: false });
});

test('Shift+Enter and composing Enter ask for no search', () => {
  const page = load();
  assert.equal(page.fire('keydown', { key: 'Enter', shiftKey: true }), false);
  assert.equal(
    page.fire('keydown', { key: 'Enter', isComposing: true }),
    false,
  );
  assert.equal(page.fire('keydown', { key: 'Enter', keyCode: 229 }), false);
  assert.deepEqual(page.take(), { typed: null, submit: false });
});

const arrowOf = (holds: boolean) => ({
  matches: () => false,
  closest: () => ({ form: { querySelector: () => (holds ? {} : null) } }),
});

test('a press on the arrow is held and does not send the form', () => {
  const page = load();
  page.box.value = 'rent help';
  page.fire('input', {});
  assert.equal(page.fire('click', { target: arrowOf(true) }), true);
  assert.deepEqual(page.take(), { typed: 'rent help', submit: true });
});

test('a press on the arrow leaves the focus in the box', () => {
  const page = load();
  assert.equal(page.fire('mousedown', { target: arrowOf(true) }), true);
  assert.equal(page.fire('mousedown', {}), false);
});

test('the button of another form still sends it', () => {
  const page = load();
  assert.equal(page.fire('click', { target: arrowOf(false) }), false);
  assert.deepEqual(page.take(), { typed: null, submit: false });
});

test('another box keeps its Enter', () => {
  const page = load();
  const other = { value: 'x', matches: () => false, closest: () => null };
  assert.equal(page.fire('keydown', { key: 'Enter', target: other }), false);
  assert.deepEqual(page.take(), { typed: null, submit: false });
});

test('nothing is held after the box takes over', () => {
  const page = load();
  page.take();
  assert.equal(page.handlers.size, 0);
});
