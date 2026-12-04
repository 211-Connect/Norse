import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  LEGACY_NEED_VOCABULARY,
  SUNE_NEED_VOCABULARY,
  isSeedScorecard,
  selectNeedVocabulary,
} from '../src/payload/components/scorecards/needVocabulary';
import { validateScorecardWeights } from '../src/payload/components/scorecards/scorecardEditorHelpers';
import { buildInitialWeights } from '../src/payload/components/scorecards/utils';

const SUNE_CODE = /^N-[A-Z]{3}(-\d{2})?$/;

function savedCodes(
  weights: Record<string, number> | undefined,
  v2ApiEnabled: boolean,
): string[] {
  const { needs } = selectNeedVocabulary(weights, v2ApiEnabled);
  const inputs = buildInitialWeights(weights, needs);
  const { parsedWeights } = validateScorecardWeights(inputs, needs);
  return Object.keys(parsedWeights ?? {});
}

describe('scorecard editor need vocabulary', () => {
  it('saves only SUNE need codes for a v2 scorecard', () => {
    const codes = savedCodes({ 'N-FOD': 0.9, 'N-FOD-01': 0.8 }, true);

    assert.equal(codes.length, SUNE_NEED_VOCABULARY.needs.length);
    assert.deepEqual(
      codes.filter((code) => !SUNE_CODE.test(code)),
      [],
    );
  });

  it('shows the stored SUNE weights of a v2 scorecard', () => {
    const weights = { 'N-FOD-01': 0.8 };
    const { needs } = selectNeedVocabulary(weights, true);

    assert.equal(buildInitialWeights(weights, needs)['N-FOD-01'], '0.8');
  });

  it('saves the same 19 old codes as before for a v1 tenant', () => {
    const codes = savedCodes({ 'FO-200': 0.9 }, false);

    assert.equal(codes.length, 19);
    assert.ok(codes.includes('FO-200'));
    assert.deepEqual(
      codes.filter((code) => code.startsWith('N-')),
      [],
    );
  });

  it('follows the flag when the stored scorecard has no weights', () => {
    assert.equal(selectNeedVocabulary({}, true), SUNE_NEED_VOCABULARY);
    assert.equal(selectNeedVocabulary(undefined, true), SUNE_NEED_VOCABULARY);
    assert.equal(selectNeedVocabulary({}, false), LEGACY_NEED_VOCABULARY);
    assert.equal(
      selectNeedVocabulary(undefined, false),
      LEGACY_NEED_VOCABULARY,
    );
  });

  it('follows the stored scorecard when the API still reads the other store', () => {
    assert.equal(
      selectNeedVocabulary({ 'FO-200': 0.9 }, true),
      LEGACY_NEED_VOCABULARY,
    );
    assert.equal(
      selectNeedVocabulary({ 'N-HOU': 0.5 }, false),
      SUNE_NEED_VOCABULARY,
    );
  });

  it('follows the flag when the stored codes are unknown', () => {
    assert.equal(
      selectNeedVocabulary({ 'ZZ-999': 1 }, false),
      LEGACY_NEED_VOCABULARY,
    );
    assert.equal(
      selectNeedVocabulary({ 'ZZ-999': 1 }, true),
      SUNE_NEED_VOCABULARY,
    );
  });

  it('treats both seed scorecards as default and a tenant row as an override', () => {
    assert.equal(isSeedScorecard('default'), true);
    assert.equal(isSeedScorecard('sune-v1'), true);
    assert.equal(
      isSeedScorecard('11111111-1111-4111-8111-111111111111'),
      false,
    );
  });

  it('lists the 90 SUNE v1 needs once each, with names', () => {
    const { needs } = SUNE_NEED_VOCABULARY;

    assert.equal(needs.length, 90);
    assert.equal(new Set(needs.map((need) => need.code)).size, 90);
    assert.deepEqual(
      needs.filter((need) => !SUNE_CODE.test(need.code) || !need.name),
      [],
    );
  });
});
