import {
  ArcjetAllowDecision,
  ArcjetBotReason,
  ArcjetRuleResult,
  type ArcjetDecision,
} from '@arcjet/next';
import { NextRequest } from 'next/server';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  type ArcjetBotIdentitySummary,
  type ArcjetProtectResult,
  botIdentityOf,
  buildArcjetRequest,
  buildDecisionRecord,
  createArcjetProtect,
  decisionSpanAttributes,
  isSignalsAutomation,
  parseHostList,
  requestFeatures,
  ruleKeysOf,
} from '../src/lib/arcjet';

const PATH = '/en/search';

const SIGNALS_AUTOMATION: ArcjetBotIdentitySummary = {
  kind: 'AUTOMATION',
  botId: '',
  operator: '',
  evidence: 'FINGERPRINT',
  spoofed: false,
  delegated: false,
};

const GOOGLEBOT_BY_IP: ArcjetBotIdentitySummary = {
  kind: 'OTHER',
  botId: 'GOOGLE_CRAWLER',
  operator: '',
  evidence: 'IP',
  spoofed: false,
  delegated: false,
};

const botReason = (
  identity?: ArcjetBotIdentitySummary,
  allowed: string[] = [],
) =>
  new ArcjetBotReason({
    allowed,
    denied: [],
    verified: false,
    spoofed: false,
    identity,
  });

const botResult = (
  identity?: ArcjetBotIdentitySummary,
  allowed: string[] = [],
  state: 'RUN' | 'DRY_RUN' = 'RUN',
) =>
  new ArcjetRuleResult({
    ruleId: '',
    fingerprint: 'fp',
    ttl: 0,
    state,
    conclusion: 'ALLOW',
    reason: botReason(identity, allowed),
  });

const allowWith = (
  results: ArcjetRuleResult[],
  reasonIdentity?: ArcjetBotIdentitySummary,
): ArcjetDecision =>
  new ArcjetAllowDecision({
    ttl: 0,
    results,
    reason: botReason(reasonIdentity),
  });

async function protectWith(decision: ArcjetDecision) {
  const protect = createArcjetProtect(
    { protect: async () => decision },
    {
      enforcement: {
        enforced: parseHostList(''),
        unenforced: parseHostList(''),
      },
    },
  );
  const request = new NextRequest(`https://example.org${PATH}`, {
    headers: {
      host: 'example.org',
      'x-forwarded-for': '8.8.8.8',
      'user-agent': 'Mozilla/5.0 Chrome/145.0.0.0',
    },
  });
  return protect(request, PATH, () => {});
}

function recordOf(result: ArcjetProtectResult) {
  const built = buildArcjetRequest({
    headers: new Headers({ host: 'example.org', 'user-agent': 'x' }),
    path: PATH,
  });
  return buildDecisionRecord({
    result,
    enforced: false,
    route: 'resource',
    tenantId: 't-1',
    context: built.context,
    features: requestFeatures(built.request.headers, built.context),
    request: built.request,
    burst: false,
  });
}

describe('Arcjet bot identity', () => {
  test('botIdentityOf: none when no bot rule reported one', () => {
    assert.equal(botIdentityOf(allowWith([botResult()])), undefined);
  });

  test('botIdentityOf: reads rule results and the concluding reason', () => {
    assert.deepEqual(
      botIdentityOf(allowWith([botResult(SIGNALS_AUTOMATION)])),
      SIGNALS_AUTOMATION,
    );
    // A cached decision carries only the concluding reason.
    assert.deepEqual(
      botIdentityOf(allowWith([], SIGNALS_AUTOMATION)),
      SIGNALS_AUTOMATION,
    );
  });

  test('botIdentityOf: the strongest evidence wins, DRY_RUN results count', () => {
    const decision = allowWith([
      botResult(SIGNALS_AUTOMATION, [], 'DRY_RUN'),
      botResult(GOOGLEBOT_BY_IP),
    ]);
    assert.deepEqual(botIdentityOf(decision), GOOGLEBOT_BY_IP);
    assert.deepEqual(
      botIdentityOf(allowWith([botResult(SIGNALS_AUTOMATION, [], 'DRY_RUN')])),
      SIGNALS_AUTOMATION,
    );
  });

  test('a Signals automation verdict reaches the result while ARCJET_SIGNALS is allowed', async () => {
    const result = await protectWith(
      allowWith([botResult(SIGNALS_AUTOMATION, ['ARCJET_SIGNALS'])]),
    );
    assert.equal(result.conclusion, 'ALLOW');
    assert.deepEqual(result.botIdentity, SIGNALS_AUTOMATION);
    assert.equal(isSignalsAutomation(result), true);
  });

  test('record fields: kind, evidence and flags; empty strings are dropped', async () => {
    const result = await protectWith(
      allowWith([botResult(SIGNALS_AUTOMATION, ['ARCJET_SIGNALS'])]),
    );
    const r = recordOf(result);
    assert.equal(r.bot_kind, 'AUTOMATION');
    assert.equal(r.bot_evidence, 'FINGERPRINT');
    assert.equal(r.bot_id, undefined);
    assert.equal(r.bot_operator, undefined);
    assert.equal(r.bot_identity_spoofed, false);
    assert.equal(r.bot_delegated, false);

    const none = recordOf(await protectWith(allowWith([botResult()])));
    for (const key of [
      'bot_kind',
      'bot_id',
      'bot_operator',
      'bot_evidence',
      'bot_identity_spoofed',
      'bot_delegated',
    ]) {
      assert.equal(none[key], undefined, key);
    }
  });

  test('Signals automation adds a capped example-record key; other identities do not', async () => {
    const flagged = await protectWith(
      allowWith([botResult(SIGNALS_AUTOMATION, ['ARCJET_SIGNALS'])]),
    );
    assert.ok(
      ruleKeysOf(flagged, 'print').includes('print:signals:automation'),
    );

    const crawler = await protectWith(allowWith([botResult(GOOGLEBOT_BY_IP)]));
    assert.equal(isSignalsAutomation(crawler), false);
    assert.equal(
      ruleKeysOf(crawler, 'print').includes('print:signals:automation'),
      false,
    );
  });

  test('span attributes carry kind and evidence only', async () => {
    const result = await protectWith(
      allowWith([botResult(SIGNALS_AUTOMATION, ['ARCJET_SIGNALS'])]),
    );
    const built = buildArcjetRequest({
      headers: new Headers({ host: 'example.org', 'user-agent': 'x' }),
      path: PATH,
    });
    const attrs = decisionSpanAttributes({
      result,
      route: 'resource',
      tenantId: 't-1',
      context: built.context,
      features: requestFeatures(built.request.headers, built.context),
      burst: false,
    });
    assert.equal(attrs['arcjet.bot.kind'], 'AUTOMATION');
    assert.equal(attrs['arcjet.bot.evidence'], 'FINGERPRINT');
  });
});
