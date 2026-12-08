import {
  ArcjetAllowDecision,
  ArcjetBotReason,
  ArcjetDenyDecision,
  ArcjetErrorDecision,
  ArcjetErrorReason,
  ArcjetFilterReason,
  ArcjetIpDetails,
  ArcjetRuleResult,
  ArcjetShieldReason,
  type ArcjetDecision,
} from '@arcjet/next';
import { NextRequest } from 'next/server';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  type ArcjetCallOptions,
  type ArcjetProtectResult,
  type CodeRuleName,
  type RuleMode,
  NO_USER_AGENT_FILTER,
  buildArcjetRequest,
  buildDecisionRecord,
  createArcjetProtect,
  formatRuleResults,
  humanHintOf,
  parseHostList,
  requestFeatures,
  ruleKeysOf,
} from '../src/lib/arcjet';

const PATH = '/en/search';
const log = () => {};

/** A direct page load of a search with a query: the `direct_search` shape. */
const DIRECT_HEADERS = {
  'user-agent': 'Mozilla/5.0 Chrome/145.0.0.0',
  'sec-fetch-site': 'none',
  'sec-fetch-mode': 'navigate',
};

function makeRequest(headers: Record<string, string> = DIRECT_HEADERS) {
  return new NextRequest(`https://example.org${PATH}`, {
    headers: { host: 'example.org', 'x-forwarded-for': '8.8.8.8', ...headers },
  });
}

const SEARCH_CALL: ArcjetCallOptions = {
  route: 'search',
  context: { method: 'GET', queryKeys: ['query'], clientReturning: false },
};

const botResult = (allowed: string[] = [], flags: { spoofed?: boolean } = {}) =>
  new ArcjetRuleResult({
    ruleId: '',
    fingerprint: 'fp',
    ttl: 0,
    state: 'RUN',
    conclusion: 'ALLOW',
    reason: new ArcjetBotReason({
      allowed,
      denied: [],
      verified: false,
      spoofed: flags.spoofed ?? false,
    }),
  });

const HOSTING_IP = () =>
  new ArcjetIpDetails({
    country: 'US',
    asnName: 'AMAZON-AES',
    isHosting: true,
    isRelay: false,
  });

const RESIDENTIAL_IP = () =>
  new ArcjetIpDetails({ country: 'US', asnName: 'COMCAST', isHosting: false });

function allowWith(
  results: ArcjetRuleResult[] = [botResult()],
  ip: ArcjetIpDetails = RESIDENTIAL_IP(),
): ArcjetDecision {
  return new ArcjetAllowDecision({
    ttl: 0,
    results,
    ip,
    reason: new ArcjetBotReason({
      allowed: [],
      denied: [],
      verified: false,
      spoofed: false,
    }),
  });
}

const ALL_LIVE: Record<CodeRuleName, RuleMode> = {
  spoofed_bot: 'LIVE',
  direct_search: 'LIVE',
  hosting_browser: 'LIVE',
};

async function decide(
  decision: ArcjetDecision,
  options: {
    headers?: Record<string, string>;
    call?: ArcjetCallOptions;
    modes?: Record<CodeRuleName, RuleMode>;
    enforced?: boolean;
  } = {},
): Promise<ArcjetProtectResult> {
  const protect = createArcjetProtect(
    { protect: async () => decision },
    {
      enforcement: {
        enforced: parseHostList(
          options.enforced === false ? '' : 'example.org',
        ),
        unenforced: parseHostList(''),
      },
      codeRuleModes: options.modes,
    },
  );
  return protect(makeRequest(options.headers), PATH, log, options.call);
}

const rulesOf = (result: ArcjetProtectResult) =>
  formatRuleResults(result.ruleResults ?? []);

describe('Arcjet rule results', () => {
  test('a filter with an undetermined expression is reported undetermined', async () => {
    const filter = new ArcjetRuleResult({
      ruleId: '',
      fingerprint: 'fp',
      ttl: 0,
      state: 'DRY_RUN',
      conclusion: 'ALLOW',
      reason: new ArcjetFilterReason({
        matchedExpressions: [],
        undeterminedExpressions: ['ip.src.hosting'],
      }),
    });
    const result = await decide(allowWith([filter]));
    assert.equal(rulesOf(result), 'filter:DRY_RUN:undetermined');
  });

  test('a DRY_RUN shield match is reported, the decision stays ALLOW', async () => {
    const shield = new ArcjetRuleResult({
      ruleId: '',
      fingerprint: 'fp',
      ttl: 0,
      state: 'DRY_RUN',
      conclusion: 'DENY',
      reason: new ArcjetShieldReason({ shieldTriggered: true }),
    });
    const result = await decide(allowWith([shield]));
    assert.equal(result.conclusion, 'ALLOW');
    assert.equal(rulesOf(result), 'shield:DRY_RUN:match');
  });

  test('a failed rule is reported as an error of an unknown rule', async () => {
    const failed = new ArcjetRuleResult({
      ruleId: '',
      fingerprint: 'fp',
      ttl: 0,
      state: 'RUN',
      conclusion: 'ERROR',
      reason: new ArcjetErrorReason('missing User-Agent header'),
    });
    const decision = new ArcjetErrorDecision({
      ttl: 0,
      results: [failed],
      reason: new ArcjetErrorReason('missing User-Agent header'),
    });
    const result = await decide(decision);
    assert.equal(result.conclusion, 'ERROR');
    // No code rules on an ERROR decision.
    assert.equal(rulesOf(result), 'unknown:LIVE:error');
  });

  test('NOT_RUN results are ignored', async () => {
    const notRun = new ArcjetRuleResult({
      ruleId: '',
      fingerprint: 'fp',
      ttl: 0,
      state: 'NOT_RUN',
      conclusion: 'ALLOW',
      reason: new ArcjetFilterReason({
        matchedExpressions: [NO_USER_AGENT_FILTER],
        undeterminedExpressions: [],
      }),
    });
    const result = await decide(allowWith([notRun]), {
      call: { route: 'resource' },
    });
    assert.equal(rulesOf(result), '');
  });
});

describe('code rule spoofed_bot', () => {
  test('DRY_RUN: a spoofed allowed bot matches, the request is allowed', async () => {
    const result = await decide(
      allowWith([botResult(['OPENAI_CRAWLER_USER'], { spoofed: true })]),
      { call: { route: 'resource' } },
    );
    assert.equal(result.conclusion, 'ALLOW');
    assert.equal(rulesOf(result), 'spoofed_bot:DRY_RUN:match');
  });

  test('LIVE: a spoofed bot is denied as a filter denial', async () => {
    const result = await decide(
      allowWith([botResult(['OPENAI_CRAWLER_USER'], { spoofed: true })]),
      { call: { route: 'resource' }, modes: ALL_LIVE },
    );
    assert.equal(result.conclusion, 'DENY');
    assert.equal(result.reasonType, 'FILTER');
    assert.equal(result.denied, true);
  });

  test('LIVE on an observe-only host: DENIED_NOT_ENFORCED, served', async () => {
    const result = await decide(
      allowWith([botResult(['OPENAI_CRAWLER_USER'], { spoofed: true })]),
      { call: { route: 'resource' }, modes: ALL_LIVE, enforced: false },
    );
    assert.equal(result.conclusion, 'DENIED_NOT_ENFORCED');
    assert.equal(result.denied, false);
  });
});

describe('code rule direct_search', () => {
  test('a direct search load with a query and no cookie matches', async () => {
    const result = await decide(allowWith(), { call: SEARCH_CALL });
    assert.equal(rulesOf(result), 'direct_search:DRY_RUN:match');
    assert.equal(result.conclusion, 'ALLOW');
  });

  test('LIVE: the match is denied', async () => {
    const result = await decide(allowWith(), {
      call: SEARCH_CALL,
      modes: ALL_LIVE,
    });
    assert.equal(result.conclusion, 'DENY');
  });

  const ctx = SEARCH_CALL.context!;
  const cases: [
    string,
    { headers?: Record<string, string>; call?: ArcjetCallOptions },
  ][] = [
    [
      'a referer',
      { headers: { ...DIRECT_HEADERS, referer: 'https://www.google.com/' } },
    ],
    [
      'same-origin navigation',
      { headers: { ...DIRECT_HEADERS, 'sec-fetch-site': 'same-origin' } },
    ],
    [
      'a session cookie',
      { call: { ...SEARCH_CALL, context: { ...ctx, clientReturning: true } } },
    ],
    [
      'no query',
      { call: { ...SEARCH_CALL, context: { ...ctx, queryKeys: [] } } },
    ],
    ['the resource route', { call: { ...SEARCH_CALL, route: 'resource' } }],
    [
      'an unknown returning state',
      {
        call: {
          ...SEARCH_CALL,
          context: { ...ctx, clientReturning: undefined },
        },
      },
    ],
  ];
  for (const [name, change] of cases) {
    test(`no match with ${name}`, async () => {
      const result = await decide(allowWith(), {
        call: SEARCH_CALL,
        ...change,
      });
      assert.equal(rulesOf(result), '');
    });
  }

  test('no match for a named allowed bot; ARCJET_SIGNALS does not count', async () => {
    const named = await decide(allowWith([botResult(['BING_CRAWLER'])]), {
      call: SEARCH_CALL,
    });
    assert.equal(rulesOf(named), '');
    const signals = await decide(allowWith([botResult(['ARCJET_SIGNALS'])]), {
      call: SEARCH_CALL,
    });
    assert.equal(rulesOf(signals), 'direct_search:DRY_RUN:match');
  });
});

describe('code rule hosting_browser', () => {
  const RESOURCE = { route: 'resource' } as const;

  test('a browser on a hosting IP matches', async () => {
    const result = await decide(allowWith([botResult()], HOSTING_IP()), {
      call: RESOURCE,
    });
    assert.equal(rulesOf(result), 'hosting_browser:DRY_RUN:match');
  });

  test('no match without sec-fetch-mode, on a relay, or for an allowed bot', async () => {
    const { 'sec-fetch-mode': _, ...noFetchMode } = DIRECT_HEADERS;
    const plain = await decide(allowWith([botResult()], HOSTING_IP()), {
      call: RESOURCE,
      headers: noFetchMode,
    });
    assert.equal(rulesOf(plain), '');

    const relay = new ArcjetIpDetails({
      country: 'US',
      isHosting: true,
      isRelay: true,
    });
    const relayed = await decide(allowWith([botResult()], relay), {
      call: RESOURCE,
    });
    assert.equal(rulesOf(relayed), '');

    const bot = await decide(
      allowWith([botResult(['GOOGLE_CRAWLER'])], HOSTING_IP()),
      { call: RESOURCE },
    );
    assert.equal(rulesOf(bot), '');
  });

  test('no IP details on an allowed decision: undetermined', async () => {
    const result = await decide(
      allowWith([botResult()], new ArcjetIpDetails()),
      { call: RESOURCE },
    );
    assert.equal(rulesOf(result), 'hosting_browser:DRY_RUN:undetermined');
  });

  test('no IP details on a local denial: not reported', async () => {
    const decision = new ArcjetDenyDecision({
      ttl: 0,
      results: [],
      reason: new ArcjetFilterReason({
        matchedExpressions: [NO_USER_AGENT_FILTER],
        undeterminedExpressions: [],
      }),
    });
    const result = await decide(decision, { call: RESOURCE });
    assert.equal(result.conclusion, 'DENY');
    assert.equal(rulesOf(result), '');
  });
});

describe('IP details in the decision record', () => {
  test('flags, ASN name and country; never the IP', async () => {
    const result = await decide(allowWith([botResult()], HOSTING_IP()), {
      call: { route: 'resource' },
    });
    const { request, context } = buildArcjetRequest({
      headers: makeRequest().headers,
      path: PATH,
    });
    const record = buildDecisionRecord({
      result,
      enforced: true,
      route: 'resource',
      tenantId: '',
      context,
      features: requestFeatures(request.headers, context),
      request,
      burst: false,
    });
    assert.equal(record.ip_hosting, true);
    assert.equal(record.ip_relay, false);
    assert.equal(record.ip_asn_name, 'AMAZON-AES');
    assert.equal(record.ip_country, 'US');
    assert.equal(record.rule_results, 'hosting_browser:DRY_RUN:match');
    assert.equal(JSON.stringify(record).includes('8.8.8.8'), false);
  });
});

describe('ruleKeysOf and humanHintOf', () => {
  test('log keys: DRY_RUN matches and broken rules, not LIVE matches', () => {
    const keys = ruleKeysOf(
      {
        denied: false,
        conclusion: 'ALLOW',
        ruleResults: [
          { rule: 'no_ua', mode: 'LIVE', outcome: 'match' },
          { rule: 'shield', mode: 'DRY_RUN', outcome: 'match' },
          { rule: 'hosting_browser', mode: 'DRY_RUN', outcome: 'undetermined' },
          { rule: 'unknown', mode: 'LIVE', outcome: 'error' },
        ],
      },
      'search',
    );
    assert.deepEqual(keys, [
      'search:shield:match',
      'search:hosting_browser:undetermined',
      'search:unknown:error',
    ]);
  });

  test('human hint: signals > returning > same_origin > none', () => {
    assert.equal(
      humanHintOf({
        ajSignalsPresent: true,
        clientReturning: true,
        secFetchSite: 'same-origin',
      }),
      'signals',
    );
    assert.equal(
      humanHintOf({
        ajSignalsPresent: false,
        clientReturning: true,
        secFetchSite: 'none',
      }),
      'returning',
    );
    assert.equal(
      humanHintOf({
        ajSignalsPresent: false,
        clientReturning: false,
        secFetchSite: 'same-origin',
      }),
      'same_origin',
    );
    assert.equal(
      humanHintOf({
        ajSignalsPresent: false,
        clientReturning: undefined,
        secFetchSite: null,
      }),
      'none',
    );
  });
});
