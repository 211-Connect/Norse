import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hitToResult } from '../src/app/(app)/features/search/v2/v2-results';

test('a v2 result keeps the service alert and its start date', () => {
  const result = hitToResult({
    _id: '1',
    _source: {
      service: { alert: 'Closed Friday', alert_start_date: '2026-09-08' },
    },
  } as unknown as Parameters<typeof hitToResult>[0]);

  assert.equal(result.alert, 'Closed Friday');
  assert.equal(result.alertStartDate, '2026-09-08');
});
