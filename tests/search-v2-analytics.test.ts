import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AnalyticsEvent } from '../src/app/(app)/shared/lib/analytics';
import {
  emergencyShownPayload,
  hotlineClickPayload,
  hotlineSource,
} from '../src/app/(app)/features/search/v2/v2-analytics';

const tenant = [{ label: 'County Crisis', number: '(555) 123-4567' }];

test('the v2 emergency events have fixed names', () => {
  assert.equal(AnalyticsEvent.V2EmergencyShown, 'v2_emergency_shown');
  assert.equal(AnalyticsEvent.V2HotlineClick, 'v2_hotline_click');
});

test('hotlineSource: tenant first, then 911, 988, else other', () => {
  assert.equal(hotlineSource('555-123-4567', tenant), 'tenant');
  assert.equal(hotlineSource('1-555-123-4567', tenant), 'tenant');
  assert.equal(hotlineSource('911', tenant), '911');
  assert.equal(hotlineSource('9-8-8', undefined), '988');
  assert.equal(hotlineSource('1-800-273-8255', tenant), 'other');
  assert.equal(hotlineSource('988', [{ label: 'x', number: '988' }]), 'tenant');
  assert.equal(hotlineSource('988', 'nope' as never), '988');
});

test('payload builders send ids, codes and flags only', () => {
  assert.deepEqual(emergencyShownPayload('popup', true), {
    mode: 'popup',
    soft: 'true',
  });
  assert.deepEqual(hotlineClickPayload('911', 'box', undefined), {
    source: '911',
    place: 'box',
  });
});
