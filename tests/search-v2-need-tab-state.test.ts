import assert from 'node:assert/strict';
import test from 'node:test';

import {
  apiTabCountOf,
  nextNeedTabs,
  pickedNeedTab,
  NO_NEED_TABS,
  ownHitsTabOf,
} from '../src/app/(app)/features/search/v2/need-tab-state';
import {
  statusFor,
  withStatus,
} from '../src/app/(app)/features/search/v2/loaded-pages';

const tabs = [
  { key: 'all_results', label: 'All results', count: 9 },
  { key: 'all_needs', label: 'Matches all needs', count: 4 },
  { key: 'N-FOD', label: 'Helps with Food', count: 7 },
];
const state = {
  tabs,
  active: 'all_needs',
  holdsOwnHits: true,
  search: 'q=food',
};

test('nextNeedTabs: a refetch keeps the last tabs and the active tab', () => {
  const fresh = { ...state, active: 'all_results' };
  assert.equal(nextNeedTabs(state, fresh, true), state);
  assert.equal(nextNeedTabs(state, fresh, false), fresh);
  assert.equal(nextNeedTabs(NO_NEED_TABS, fresh, true), NO_NEED_TABS);
});

test('ownHitsTabOf: the pick wins at once, before the effect-written active', () => {
  assert.equal(ownHitsTabOf(state, 'q=food', null), 'all_needs');
  assert.equal(ownHitsTabOf(state, 'q=food', 'N-FOD'), 'N-FOD');
  assert.equal(ownHitsTabOf(state, 'q=food', 'N-GONE'), 'all_needs');
});

test('ownHitsTabOf: nothing for another search or a state without own hits', () => {
  assert.equal(ownHitsTabOf(state, 'q=rent', 'N-FOD'), null);
  assert.equal(
    ownHitsTabOf({ ...state, holdsOwnHits: false }, 'q=food', 'N-FOD'),
    null,
  );
  assert.equal(ownHitsTabOf(NO_NEED_TABS, '', null), null);
});

test('apiTabCountOf: the count of the picked tab; null on All or another search', () => {
  assert.equal(apiTabCountOf(state, 'q=food', 'N-FOD'), 7);
  assert.equal(apiTabCountOf(state, 'q=food', null), 4);
  assert.equal(
    apiTabCountOf({ ...state, tabs: [] }, 'q=food', 'all_results'),
    null,
  );
  assert.equal(apiTabCountOf(state, 'q=food', 'all_results'), null);
  assert.equal(apiTabCountOf(state, 'q=rent', 'N-FOD'), null);
});

test('statusFor: A -> B -> A mid-load keeps A busy, and each key settles alone', () => {
  const a = withStatus({}, 'A', { loading: true });
  const both = withStatus(a, 'B', { loading: true });
  assert.equal(statusFor(both, 'A').loading, true);
  const settled = withStatus(both, 'A', { loading: false });
  assert.equal(statusFor(settled, 'A').loading, false);
  assert.equal(statusFor(settled, 'B').loading, true);
  assert.equal(statusFor(settled, 'C').loading, false);
});

test('pickedNeedTab: a pick counts only for the same raw search; else the URL tab', () => {
  const raw = 'query=food&needs=N-FOD-01&crisis=1';
  const pick = { key: 'N-FOD', search: raw };
  assert.equal(pickedNeedTab(pick, raw, 'all_needs'), 'N-FOD');
  assert.equal(
    pickedNeedTab(pick, 'query=food&needs=N-FOD-01', 'all_needs'),
    'all_needs',
  );
  assert.equal(pickedNeedTab(null, raw, null), null);
});
