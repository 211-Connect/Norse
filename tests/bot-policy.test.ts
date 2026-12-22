import {
  ArcjetAllowDecision,
  ArcjetBotReason,
  ArcjetDenyDecision,
} from '@arcjet/next';
import { detectBot } from '@arcjet/analyze';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { applyBotPolicy, isPolicyDenied } from '../src/lib/arcjet/bot-policy';
import {
  BOT_CATALOG,
  BOT_POLICY_PRESETS,
  type BotPolicyOverrides,
  botEntry,
  botOfUserAgent,
  botVerdictFor,
  createBotVerdict,
  DEFAULT_BOT_VERDICT,
  disallowedRobotsAgents,
  indexableRobotsRulesFor,
  parseBotPolicy,
  renderRobotsTxt,
  resolveBotVerdict,
  validateBotPolicy,
} from '../src/lib/bot-policy';
import { ARCJET_DETECT_BOT_ALLOW } from '../src/lib/bot-policy/catalog';
import { createMinuteLimitDecider } from '../src/lib/load-shed/minute-limit';

describe('bot policy: layers and presets', () => {
  test('default: category verdicts; every search engine allowed', () => {
    const v = DEFAULT_BOT_VERDICT;
    assert.equal(v('GOOGLE_CRAWLER'), 'allow');
    assert.equal(v('OPENAI_CRAWLER_USER'), 'allow');
    assert.equal(v('OPENAI_CRAWLER'), 'deny');
    assert.equal(v('BYTEDANCE_CRAWLER'), 'deny');
    assert.equal(v('YISOU_CRAWLER'), 'allow');
    assert.equal(v('SOGOU_CRAWLER'), 'allow');
    assert.equal(v('PETALSEARCH_CRAWLER'), 'allow');
    assert.equal(v('FACEBOOK_CRAWLER'), 'allow');
    assert.equal(v('AMAZON_CRAWLER'), 'deny');
    assert.equal(v('AMAZON_SEARCHBOT'), 'allow');
    assert.equal(v('UNKNOWN_BOT'), 'deny');
    assert.equal(v('ARCJET_SIGNALS'), 'allow');
    assert.equal(v('CURL'), 'deny');
  });

  test('a label the catalog does not know falls in Other and is denied', () => {
    assert.equal(botEntry('SOME_NEW_BOT').category, 'other');
    assert.equal(DEFAULT_BOT_VERDICT('SOME_NEW_BOT'), 'deny');
  });

  test('allow_all_identified denies only botnets and unidentified, not ARCJET_SIGNALS', () => {
    const v = createBotVerdict({ preset: 'allow_all_identified' });
    assert.equal(v('OPENAI_CRAWLER'), 'allow');
    assert.equal(v('CURL'), 'allow');
    assert.equal(v('UNKNOWN_BOT'), 'deny');
    assert.equal(botEntry('AMADEY_BOTNET').category, 'botnets');
    assert.equal(v('AMADEY_BOTNET'), 'deny');
    assert.equal(v('ARCJET_SIGNALS'), 'allow');
  });

  test('search_engines_only and the AI presets', () => {
    const search = createBotVerdict({ preset: 'search_engines_only' });
    assert.equal(search('GOOGLE_CRAWLER'), 'allow');
    assert.equal(search('FACEBOOK_SHARE_CRAWLER'), 'deny');
    assert.equal(search('OPENAI_CRAWLER_USER'), 'deny');
    assert.equal(search('ARCJET_SIGNALS'), 'allow');

    const noTraining = createBotVerdict({ preset: 'no_ai_training' });
    assert.equal(noTraining('OPENAI_CRAWLER'), 'deny');
    assert.equal(noTraining('OPENAI_CRAWLER_USER'), 'allow');
    assert.equal(noTraining('OPENAI_CRAWLER_SEARCH'), 'allow');

    const noAi = createBotVerdict({ preset: 'no_ai' });
    assert.equal(noAi('OPENAI_CRAWLER'), 'deny');
    assert.equal(noAi('OPENAI_CRAWLER_USER'), 'deny');
    assert.equal(noAi('OPENAI_CRAWLER_SEARCH'), 'deny');
    assert.equal(noAi('GOOGLE_CRAWLER'), 'allow');
  });

  test('bot override > category override > preset', () => {
    const policy: BotPolicyOverrides = {
      categories: { search_engines: 'deny', botnets: 'allow' },
      bots: { GOOGLE_CRAWLER: 'allow', UNKNOWN_BOT: 'allow' },
    };
    assert.equal(resolveBotVerdict(policy, 'GOOGLE_CRAWLER').source, 'bot');
    assert.equal(resolveBotVerdict(policy, 'GOOGLE_CRAWLER').verdict, 'allow');
    const bing = resolveBotVerdict(policy, 'BING_CRAWLER');
    assert.deepEqual([bing.verdict, bing.source], ['deny', 'category']);
    const yisou = resolveBotVerdict({}, 'YISOU_CRAWLER');
    assert.deepEqual([yisou.verdict, yisou.source], ['allow', 'preset']);
    // ARCJET_SIGNALS: allowed by every preset, but a category override wins.
    const signals = resolveBotVerdict(
      { categories: { unidentified: 'deny' } },
      'ARCJET_SIGNALS',
    );
    assert.deepEqual([signals.verdict, signals.source], ['deny', 'category']);
    // Botnets and UNKNOWN_BOT can be allowed.
    const v = createBotVerdict(policy);
    assert.equal(v('AMADEY_BOTNET'), 'allow');
    assert.equal(v('UNKNOWN_BOT'), 'allow');
  });

  test('parse cleans the stored value; validate names the problems', () => {
    assert.deepEqual(parseBotPolicy(null), {});
    assert.deepEqual(
      parseBotPolicy({
        preset: 'default',
        categories: { search_engines: 'deny', nope: 'allow' },
        bots: { GOOGLE_CRAWLER: 'maybe', CURL: 'allow', 'bad key': 'deny' },
        extra: 1,
      }),
      { categories: { search_engines: 'deny' }, bots: { CURL: 'allow' } },
    );
    assert.deepEqual(validateBotPolicy(undefined), []);
    assert.deepEqual(validateBotPolicy({ preset: 'no_ai' }), []);
    assert.equal(validateBotPolicy([]).length, 1);
    assert.equal(
      validateBotPolicy({
        preset: 'x',
        categories: { nope: 'allow' },
        bots: { CURL: 'maybe' },
        extra: true,
      }).length,
      4,
    );
  });

  test('botVerdictFor shares one function per policy', () => {
    assert.equal(botVerdictFor(undefined), DEFAULT_BOT_VERDICT);
    assert.equal(botVerdictFor({ preset: 'default' }), DEFAULT_BOT_VERDICT);
    assert.equal(
      botVerdictFor({ preset: 'no_ai' }),
      botVerdictFor({ preset: 'no_ai' }),
    );
  });
});

describe('bot policy: robots.txt agrees with the verdicts', () => {
  const policies: BotPolicyOverrides[] = [
    ...BOT_POLICY_PRESETS.map((preset) => ({ preset })),
    { categories: { search_engines: 'deny' } },
    { bots: { GOOGLE_CRAWLER: 'deny' } },
    { bots: { GOOGLE_CRAWLER: 'deny', GOOGLE_CRAWLER_MOBILE: 'deny' } },
    { preset: 'no_ai', bots: { OPENAI_CRAWLER_USER: 'allow' } },
    { categories: { ai_training: 'allow' }, bots: { OPENAI_CRAWLER: 'deny' } },
  ];

  for (const policy of policies) {
    test(JSON.stringify(policy), () => {
      const verdictOf = createBotVerdict(policy);
      const disallowed = new Set(disallowedRobotsAgents(verdictOf));
      const labelsOf = new Map<string, string[]>();
      for (const entry of BOT_CATALOG) {
        for (const token of entry.robots) {
          labelsOf.set(token, [...(labelsOf.get(token) ?? []), entry.id]);
        }
      }
      for (const [token, labels] of labelsOf) {
        const allDenied = labels.every((id) => verdictOf(id) === 'deny');
        assert.equal(
          disallowed.has(token),
          allDenied,
          `${token} (${labels.join(', ')})`,
        );
      }
      for (const token of disallowed) assert.ok(labelsOf.has(token), token);
    });
  }

  test('a token shared by an allowed label stays open', () => {
    const verdictOf = createBotVerdict({ bots: { GOOGLE_CRAWLER: 'deny' } });
    assert.ok(!disallowedRobotsAgents(verdictOf).includes('Googlebot'));
  });

  test('default robots.txt: denied group first, then * with crawl delay', () => {
    const text = renderRobotsTxt(indexableRobotsRulesFor(DEFAULT_BOT_VERDICT));
    const groups = text.trim().split(/\n\s*\n/);
    assert.match(groups[0], /User-Agent: GPTBot/);
    assert.match(groups[0], /User-Agent: Bytespider/);
    assert.match(groups[0], /Disallow: \/$/m);
    assert.doesNotMatch(groups[0], /User-Agent: Googlebot$/m);
    assert.match(groups[1], /User-Agent: \*/);
    assert.match(groups[1], /Crawl-delay: 10/);
  });

  test('allowing everything leaves only the * group', () => {
    const rules = indexableRobotsRulesFor(() => 'allow');
    assert.equal(rules.length, 1);
    assert.equal(rules[0].userAgent, '*');
  });
});

describe('botOfUserAgent', () => {
  test('the longest matching token wins', () => {
    assert.equal(botOfUserAgent('Googlebot-Image/1.0'), 'GOOGLE_CRAWLER_IMAGE');
    assert.equal(
      botOfUserAgent(
        'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      ),
      'GOOGLE_CRAWLER',
    );
    assert.equal(
      botOfUserAgent(
        'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2)',
      ),
      'OPENAI_CRAWLER',
    );
  });

  test('a browser or no User-Agent is no bot', () => {
    assert.equal(
      botOfUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      ),
      undefined,
    );
    assert.equal(botOfUserAgent(undefined), undefined);
    // In-app browsers whose names contain a crawler's.
    assert.equal(
      botOfUserAgent(
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 DaumApps/8.4.2',
      ),
      undefined,
    );
    assert.equal(
      botOfUserAgent(
        'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 SogouMobileBrowser/5.39.6',
      ),
      undefined,
    );
    assert.equal(botOfUserAgent('WhatsApp/2.23.20.0 A'), 'WHATSAPP_CRAWLER');
    assert.equal(
      botOfUserAgent(
        'Sogou web spider/4.0(+http://www.sogou.com/docs/help/webmasters.htm#07)',
      ),
      'SOGOU_CRAWLER',
    );
    assert.equal(botOfUserAgent(''), undefined);
  });
});

describe('applyBotPolicy', () => {
  const botDecision = (
    allowed: string[],
    denied: string[],
    Decision:
      typeof ArcjetAllowDecision | typeof ArcjetDenyDecision = denied.length
      ? ArcjetDenyDecision
      : ArcjetAllowDecision,
  ) =>
    new Decision({
      ttl: 0,
      results: [],
      reason: new ArcjetBotReason({
        allowed,
        denied,
        verified: false,
        spoofed: false,
      }),
    });

  test('the policy denies a bot Arcjet allowed', () => {
    const outcome = applyBotPolicy(botDecision(['OPENAI_CRAWLER'], []));
    assert.deepEqual(outcome.denied, ['OPENAI_CRAWLER']);
    assert.ok(isPolicyDenied(outcome));
  });

  test('a tenant that allows UNKNOWN_BOT turns an Arcjet denial into an allow', () => {
    const decision = botDecision([], ['UNKNOWN_BOT']);
    assert.ok(isPolicyDenied(applyBotPolicy(decision)));
    const outcome = applyBotPolicy(
      decision,
      createBotVerdict({ bots: { UNKNOWN_BOT: 'allow' } }),
    );
    assert.deepEqual(outcome.allowed, ['UNKNOWN_BOT']);
    assert.ok(!isPolicyDenied(outcome));
  });

  test('print allows only search engines and previews the tenant allows', () => {
    const google = botDecision(['GOOGLE_CRAWLER'], []);
    assert.ok(!isPolicyDenied(applyBotPolicy(google, undefined, 'print')));
    assert.ok(
      isPolicyDenied(
        applyBotPolicy(
          google,
          createBotVerdict({ bots: { GOOGLE_CRAWLER: 'deny' } }),
          'print',
        ),
      ),
    );
    const userAi = botDecision(['OPENAI_CRAWLER_USER'], []);
    assert.ok(!isPolicyDenied(applyBotPolicy(userAi)));
    assert.ok(isPolicyDenied(applyBotPolicy(userAi, undefined, 'print')));
  });

  test('a plain allow with no bots is not denied', () => {
    const outcome = applyBotPolicy(botDecision([], []));
    assert.deepEqual(outcome.identified, []);
    assert.ok(!isPolicyDenied(outcome));
  });

  // What Arcjet 1.16 returns with ARCJET_DETECT_BOT_ALLOW: the bot name plus
  // every allow-list category it matched (recorded from @arcjet/analyze).
  const ARCJET_ALLOWED = {
    bing: ['BING_CRAWLER', 'CATEGORY:SEARCH_ENGINE', 'CATEGORY:MICROSOFT'],
    google: ['CATEGORY:SEARCH_ENGINE', 'GOOGLE_CRAWLER', 'CATEGORY:GOOGLE'],
    facebook: [
      'FACEBOOK_SHARE_CRAWLER',
      'CATEGORY:META',
      'CATEGORY:PREVIEW',
      'CATEGORY:AI',
      'CATEGORY:SOCIAL',
    ],
    oaiSearch: [
      'CATEGORY:AI',
      'OPENAI_CRAWLER_SEARCH',
      'CATEGORY:SEARCH_ENGINE',
    ],
  };

  test('Arcjet category tags are not judged as bots', () => {
    for (const [name, allowed] of Object.entries(ARCJET_ALLOWED)) {
      const outcome = applyBotPolicy(botDecision(allowed, []));
      assert.ok(!isPolicyDenied(outcome), `${name}: ${outcome.denied}`);
      assert.ok(
        outcome.identified.every((bot) => !bot.startsWith('CATEGORY:')),
        `${name}: ${outcome.identified}`,
      );
    }
    assert.deepEqual(
      applyBotPolicy(botDecision(ARCJET_ALLOWED.google, [])).allowed,
      ['GOOGLE_CRAWLER'],
    );
  });

  test('a denied bot is still denied, and counted under its own name', () => {
    const outcome = applyBotPolicy(
      botDecision(['CATEGORY:AI', 'OPENAI_CRAWLER', 'CATEGORY:OPENAI'], []),
    );
    assert.deepEqual(outcome.denied, ['OPENAI_CRAWLER']);
    assert.ok(isPolicyDenied(outcome));
  });

  test('print still allows a search engine that comes with its tags', () => {
    const outcome = applyBotPolicy(
      botDecision(ARCJET_ALLOWED.bing, []),
      undefined,
      'print',
    );
    assert.ok(!isPolicyDenied(outcome), String(outcome.denied));
  });

  test('a category tag allowed by name does not change the verdict', () => {
    // Bot keys must look like labels, so a tag can never be stored as one;
    // a tenant that allows everything in "other" still gets the bot's own
    // verdict.
    const verdict = createBotVerdict({ categories: { other: 'allow' } });
    const outcome = applyBotPolicy(
      botDecision(['CATEGORY:AI', 'GPTBOT_LIKE_UNKNOWN'], []),
      verdict,
    );
    assert.deepEqual(outcome.allowed, ['GPTBOT_LIKE_UNKNOWN']);
  });
});

describe('applyBotPolicy with Arcjet’s own bot detection', () => {
  const USER_AGENTS: Record<string, { ua: string; allowed: boolean }> = {
    bingbot: {
      ua: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
      allowed: true,
    },
    googlebot: {
      ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      allowed: true,
    },
    facebook: {
      ua: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      allowed: true,
    },
    oaiSearch: {
      ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot',
      allowed: true,
    },
    gptbot: {
      ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot',
      allowed: false,
    },
    curl: { ua: 'curl/8.4.0', allowed: false },
  };

  for (const [name, { ua, allowed }] of Object.entries(USER_AGENTS)) {
    test(`${name} is ${allowed ? 'allowed' : 'denied'} by the Default policy`, async () => {
      const silent = () => {};
      const result = await detectBot(
        {
          log: { debug: silent, info: silent, warn: silent, error: silent },
          characteristics: [],
        },
        {
          ip: '203.0.113.7',
          method: 'GET',
          host: 'example.org',
          path: '/search',
          headers: { 'user-agent': ua },
        },
        {
          tag: 'allowed-bot-config',
          val: {
            entities: [...ARCJET_DETECT_BOT_ALLOW],
            skipCustomDetect: true,
          },
        },
      );
      assert.ok(result, 'Arcjet WebAssembly bot detection ran');
      const decision = (
        result.denied.length ? ArcjetDenyDecision : ArcjetAllowDecision
      ) as typeof ArcjetAllowDecision;
      const outcome = applyBotPolicy(
        new decision({
          ttl: 0,
          results: [],
          reason: new ArcjetBotReason({
            allowed: result.allowed,
            denied: result.denied,
            verified: false,
            spoofed: false,
          }),
        }),
      );
      assert.equal(
        !isPolicyDenied(outcome),
        allowed,
        `Arcjet allowed ${result.allowed}, denied ${result.denied}; policy denied ${outcome.denied}`,
      );
    });
  }
});

describe('createMinuteLimitDecider', () => {
  function setup({ searchEngine = 3, bot = 2, tenant = 3, landing = 2 } = {}) {
    const counts = new Map<string, number>();
    const decider = createMinuteLimitDecider({
      limits: {
        maxPerMinutePerTenant: tenant,
        landingMaxPerMinute: landing,
        botLanes: {
          search_engine: { maxConcurrent: 1, maxPerMinute: searchEngine },
          bot: { maxConcurrent: 1, maxPerMinute: bot },
        },
      },
      timeoutMs: 20,
      now: () => Date.parse('2026-12-04T12:00:10.000Z'),
      increment: async (key) => {
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        return count;
      },
    });
    const decide = (
      key: string,
      name: string | undefined,
      limitedForPeople = true,
    ) => decider({ key, bot: name, limitedForPeople, newOnLandingPage: false });
    const decideLanding = (key: string, name?: string) =>
      decider({
        key,
        bot: name,
        limitedForPeople: false,
        newOnLandingPage: true,
      });
    const keys = () => [...counts.keys()].map((k) => k.replace(/:\d+$/, ''));
    return { decide, decideLanding, keys };
  }
  const overBot = { allowed: false, limit: 'bot_minute' };

  test('a bot counts in one bucket across tenants, not in the tenant', async () => {
    const { decide, keys } = setup();
    assert.deepEqual(await decide('t1', 'TIKTOK_CRAWLER'), { allowed: true });
    assert.deepEqual(await decide('t2', 'TIKTOK_CRAWLER'), { allowed: true });
    assert.deepEqual(await decide('t3', 'TIKTOK_CRAWLER'), overBot);
    assert.deepEqual(keys(), ['loadshed:bot:TIKTOK_CRAWLER']);
  });

  test('a bot over its limit leaves people and other bots alone', async () => {
    const { decide } = setup();
    for (let i = 0; i < 10; i += 1) await decide('t1', 'TIKTOK_CRAWLER');
    assert.deepEqual(await decide('t1', undefined), { allowed: true });
    assert.deepEqual(await decide('t1', 'SEMRUSH_CRAWLER'), { allowed: true });
    assert.deepEqual(await decide('t1', 'GOOGLE_CRAWLER'), { allowed: true });
  });

  test('Google and Bing have the search engine limit, each their own', async () => {
    const { decide } = setup();
    for (const name of ['GOOGLE_CRAWLER', 'BING_CRAWLER']) {
      for (let i = 0; i < 3; i += 1) {
        assert.deepEqual(await decide('t1', name), { allowed: true });
      }
      assert.deepEqual(await decide('t1', name), overBot);
    }
  });

  test('people over the tenant limit get minute, only on limited pages', async () => {
    const { decide } = setup({ tenant: 1 });
    await decide('t1', undefined);
    assert.deepEqual(await decide('t1', undefined), {
      allowed: false,
      limit: 'minute',
    });
    assert.deepEqual(await decide('t1', undefined, false), { allowed: true });
  });

  test('bots are limited on every page', async () => {
    const { decide } = setup({ bot: 1 });
    await decide('t1', 'TIKTOK_CRAWLER', false);
    assert.deepEqual(await decide('t1', 'TIKTOK_CRAWLER', false), overBot);
  });

  test('landing pages: new clients share a bucket per tenant', async () => {
    const { decide, decideLanding, keys } = setup();
    assert.deepEqual(await decideLanding('t1'), { allowed: true });
    assert.deepEqual(await decideLanding('t1'), { allowed: true });
    assert.deepEqual(await decideLanding('t1'), {
      allowed: false,
      limit: 'landing_minute',
    });
    assert.deepEqual(await decideLanding('t2'), { allowed: true });
    // Search and returning visitors keep their own budget.
    assert.deepEqual(await decide('t1', undefined), { allowed: true });
    assert.deepEqual(await decide('t1', undefined, false), { allowed: true });
    assert.deepEqual(keys(), [
      'loadshed:landing:t1',
      'loadshed:landing:t2',
      'loadshed:t1',
    ]);
  });

  test('landing pages: a named bot never uses that bucket', async () => {
    const on = setup({ landing: 1 });
    for (let i = 0; i < 3; i += 1) {
      assert.deepEqual(await on.decideLanding('t1', 'GOOGLE_CRAWLER'), {
        allowed: true,
      });
    }
    const laneOff = setup({ landing: 1, searchEngine: 0 });
    for (let i = 0; i < 5; i += 1) {
      assert.deepEqual(await laneOff.decideLanding('t1', 'GOOGLE_CRAWLER'), {
        allowed: true,
      });
    }
  });

  test('landing pages: 0 turns the limit off', async () => {
    const { decideLanding, keys } = setup({ landing: 0 });
    for (let i = 0; i < 5; i += 1) {
      assert.deepEqual(await decideLanding('t1'), { allowed: true });
    }
    assert.deepEqual(keys(), []);
  });

  test('a lane limit of 0 counts its bots in the tenant bucket', async () => {
    const { decide } = setup({ searchEngine: 0, tenant: 1 });
    await decide('t1', 'GOOGLE_CRAWLER');
    assert.deepEqual(await decide('t1', 'GOOGLE_CRAWLER'), {
      allowed: false,
      limit: 'minute',
    });
  });
});
