import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AnalyticsEvent } from '../src/app/(app)/shared/lib/analytics';
import {
  emergencyShownPayload,
  hotlineClickPayload,
  hotlineSource,
  questionAnsweredPayload,
  questionShownPayload,
} from '../src/app/(app)/features/search/v2/v2-analytics';

const tenant = [{ label: 'County Crisis', number: '(555) 123-4567' }];

test('the four v2 events have fixed names', () => {
  assert.equal(AnalyticsEvent.V2QuestionShown, 'v2_question_shown');
  assert.equal(AnalyticsEvent.V2QuestionAnswered, 'v2_question_answered');
  assert.equal(AnalyticsEvent.V2EmergencyShown, 'v2_emergency_shown');
  assert.equal(AnalyticsEvent.V2HotlineClick, 'v2_hotline_click');
});

test('hotlineSource: tenant first, then 911, 988, else other', () => {
  assert.equal(hotlineSource('555-123-4567', tenant), 'tenant');
  assert.equal(hotlineSource('1-555-123-4567', tenant), 'tenant');
  assert.equal(hotlineSource('911', tenant), '911');
  assert.equal(hotlineSource('9-8-8', undefined), '988');
  assert.equal(hotlineSource('1-800-273-8255', tenant), 'other');
  // a tenant that lists 988 itself is the tenant's line
  assert.equal(hotlineSource('988', [{ label: 'x', number: '988' }]), 'tenant');
  assert.equal(hotlineSource('988', 'nope' as never), '988');
});

test('payload builders send ids, codes and flags only', () => {
  assert.deepEqual(questionShownPayload({ id: 'q-1', type: 'confirm_urgency' }), {
    question_id: 'q-1',
    type: 'urgency',
  });
  assert.deepEqual(
    questionAnsweredPayload({ id: 'q-1', type: 'need' }, ['N-1', 'N-2']),
    {
      question_id: 'q-1',
      type: 'need',
      answers: 'N-1,N-2',
      skipped: 'false',
    },
  );
  assert.deepEqual(questionAnsweredPayload({ id: 'q-1', type: 'need' }, []), {
    question_id: 'q-1',
    type: 'need',
    answers: '',
    skipped: 'true',
  });
  assert.deepEqual(emergencyShownPayload('popup', true), {
    mode: 'popup',
    soft: 'true',
  });
  assert.deepEqual(hotlineClickPayload('911', 'box', undefined), {
    source: '911',
    place: 'box',
  });
});
