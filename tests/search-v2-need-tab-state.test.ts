import assert from 'node:assert/strict';
import test from 'node:test';

import {
  nextNeedTabs,
  pickedNeedTab,
  NO_NEED_TABS,
} from '../src/app/(app)/features/search/v2/need-tab-state';
import {
  statusFor,
  withStatus,
} from '../src/app/(app)/features/search/v2/loaded-pages';

const tabs = [
  { key: 'all_results', label: 'All results', count: 9 },
  { key: 'all_needs', label: 'All needs', count: 4 },
  { key: 'N-FOD', label: 'Food', count: 7 },
];
const state = {
  tabs,
  active: 'all_needs',
  search: 'q=food',
};

test('nextNeedTabs: a refetch keeps the last tabs and the active tab', () => {
  const fresh = { ...state, active: 'all_results' };
  assert.equal(nextNeedTabs(state, fresh, true), state);
  assert.equal(nextNeedTabs(state, fresh, false), fresh);
  assert.equal(nextNeedTabs(NO_NEED_TABS, fresh, true), NO_NEED_TABS);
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
