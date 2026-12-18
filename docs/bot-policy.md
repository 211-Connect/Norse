# Bot policy: which bots may use a site (ISS-2886)

One per-tenant answer to "may this bot use the site?". It drives both:

- **robots.txt**: polite bots are told to stay away, so they never cost a
  render or an Arcjet decision;
- **bot protection** ([bot-protection.md](/docs/bot-protection.md)): bots
  that ignore robots.txt get a 403 on enforced hosts.

Both read the same verdicts, so they cannot drift apart. Every tenant starts
on the **Default** policy and can change it in the CMS.

## Where it is configured

Payload: **Sites → (site) → SEO Settings → Bots and crawlers**
(`tenants.seo.botPolicy`, a JSON field with a custom editor,
`src/payload/components/BotPolicyField`). Who can edit it: the same roles
as "Hide this site from search engines" (super admin and support).

The whole **SEO Settings** group is shown only when the CMS was built with
`NEXT_PUBLIC_ALLOW_SEARCH_ENGINES=true` (production). Dev builds set it to
`false`, so search engines are shut out of every page anyway and the sites sit
behind the dev access gate ([dev-access-gate.md](dev-access-gate.md)); there
the group is replaced by a note ("SEO settings are available in production
only …"). Stored values are kept. To work on the editor locally, set the
variable to `true` and restart. See [seo.md](seo.md#seo-settings-in-the-cms).

The editor has:

- **Starting point**: a preset (below).
- **A tree** of categories → bots, sorted by name, collapsed with counts,
  with a search box. Each category and bot is Inherit / Allow / Deny. Every
  row shows its effective verdict and why ("Default preset: Search engines
  allowed", "Set to allow for this site").
- **Effective policy**: how many bots are allowed and denied, and a
  robots.txt preview.

Only the tenant's choices are stored, e.g.
`{ "preset": "no_ai", "bots": { "OPENAI_CRAWLER_USER": "allow" } }`. An
empty choice is `null` (the Default). Unknown keys are refused on save
(`validateBotPolicy`) and ignored on read (`parseBotPolicy`), so a bad
document falls back to the Default instead of failing a request.

Changes apply once the tenant cache is refreshed: the save hook clears
Redis and the saving instance's memory; other instances' memory copies
expire within a minute ([caching.md](/docs/caching.md)).

"Hide this site from search engines" and the non-production gate still win:
with either on, robots.txt disallows every crawler whatever the policy.

## How a verdict is resolved

For one bot label, the first that applies:

1. the tenant's choice for that **bot**;
2. the tenant's choice for its **category**;
3. the preset's verdict for the **category**.

There are no per-bot defaults: every bot follows its category until a
tenant chooses otherwise (e.g. every search engine is allowed; a site that
does not want Yisou, Sogou or Petal denies them in the CMS). The one
exception is `ARCJET_SIGNALS`, allowed by every preset while its
false-positive rate is observed (`OBSERVED_BOTS`); a tenant's bot or
category choice still wins.

`resolveBotVerdict` in `src/lib/bot-policy/policy.ts` returns the verdict
and the reason shown in the editor. `botVerdictFor(stored)` builds a
memoised verdict function once per distinct policy (at most 500 kept). Per
request: no stored policy returns the Default at once; otherwise the small
stored value is cleaned and serialized to find the shared function. Each
verdict is then memoised per label.

Any bot can be allowed, including botnets and `UNKNOWN_BOT`.

### Categories

Our own, one per bot, seeded from Arcjet's categories
(`ARCJET_CATEGORY_SEED`) and corrected by hand (`BOT_FACTS`). Defaults:

| Category | Default |
| --- | --- |
| Search engines | allow |
| AI search indexing (OAI-SearchBot, Claude-SearchBot, Amazon search, …) | allow |
| AI on a person's request (ChatGPT-User, Claude-User, …) | allow |
| AI agents and coding tools | deny |
| AI training (GPTBot, ClaudeBot, Amazonbot, Bytespider, CCBot is in Archives) | deny |
| AI data APIs (Exa, Linkup, ShapBot, …) | deny |
| Previews and messaging | allow |
| Social networks (incl. Facebook's crawler) | allow |
| Feed readers | allow |
| Accessibility | allow |
| Monitors and site audits (incl. Siteimprove, HubSpot) | allow |
| Ads verification (AdsBot, the ad platforms' own checks) | allow |
| SEO tools | deny |
| Archives and research (Internet Archive, Turnitin, CCBot) | deny |
| HTTP libraries and tools (curl, python-requests, …) | deny |
| Other identified bots (and any label the catalog does not know) | deny |
| Botnets | deny |
| Unidentified automation (`UNKNOWN_BOT`, `ARCJET_SIGNALS`) | deny |

### Presets

| Preset | Categories |
| --- | --- |
| Default | as above |
| Allow all identified bots | all allowed except Botnets and Unidentified |
| Search engines only | only Search engines allowed |
| No AI training | all allowed except Botnets, Unidentified, AI training, AI data APIs |
| No AI | Default with every AI category denied |

Launch defaults are static and category-based. A "spiky bot" rule (deny
bots with ≥1% rate-limited or ≥5% busy requests; search engines and
previews exempt) is to be decided from the analytics about two weeks after
release (ISS-2910).

## The catalog

`src/lib/bot-policy/catalog.ts` builds `BOT_CATALOG` from Arcjet's
well-known bots (`@arcjet/protocol/well-known-bots`) plus `BOT_FACTS` in
`catalog-data.ts`:

- **id**: the Arcjet label (`GOOGLE_CRAWLER`). Labels seen in production
  traffic but missing from the installed SDK are added by hand
  (`notInSdk`).
- **category**, and optionally a **note** shown in the editor.
- **robots**: the robots.txt user-agent tokens (`Googlebot`). Bots with no
  token cannot be addressed in robots.txt; only bot protection denies them.
- **userAgents**: substrings that name the bot in a User-Agent (defaults to
  the robots tokens), used by the load limits.
- **robotsOnly**: tokens that only exist in robots.txt (`Google-Extended`,
  `Applebot-Extended`); Arcjet never reports them.

To change the default for every site, move the bot to another category in
`catalog-data.ts` (code change and deploy). Arcjet SDK upgrades add labels; new labels land in their
seeded category, or in Other.

## Arcjet

`detectBot` allows every Arcjet category (`ARCJET_DETECT_BOT_ALLOW`), so it
only names bots. `applyBotPolicy` (`src/lib/arcjet/bot-policy.ts`) reads the
labels of every live bot result (and of the decision's own reason) and
denies the request when any label is denied for the tenant. Arcjet lists
the allow-list categories a bot matched next to its name (Bingbot comes back
as `BING_CRAWLER`, `CATEGORY:SEARCH_ENGINE`, `CATEGORY:MICROSOFT`); those
`CATEGORY:` tags are skipped (`isArcjetCategoryTag`), because judged as
labels they land in Other, which is denied by default, and would deny every
bot that carries one. `tests/bot-policy.test.ts` runs Arcjet's own
detection on real crawler User-Agents to keep this true. Arcjet's own
denials (`UNKNOWN_BOT`, labels in no category) are re-decided the same way,
which is what lets a tenant allow them. A denial from another live rule
(rate limit, filter, shield) still stands. The tenant's verdict function is
read per request in `protectPage` (`tenantBotVerdict` in
`src/lib/arcjet-page.ts`); no tenant or a failed lookup uses the Default.

**Print action**: a bot must be allowed by the tenant **and** be in Arcjet's
`CATEGORY:SEARCH_ENGINE` or `CATEGORY:PREVIEW` (`PRINT_ARCJET_CATEGORIES`,
`isPrintAllowedBot`), plus `OBSERVED_BOTS` (`ARCJET_SIGNALS`).

The policy matches the User-Agent. Whether the IP really belongs to that
bot is the `spoofed_bot` code rule's job.

## robots.txt

`src/app/robots.ts` → `indexableRobotsRules` → `indexableRobotsRulesFor`
(`src/lib/bot-policy/robots.ts`):

```
User-Agent: GPTBot
User-Agent: Bytespider
…                     every robots token whose labels are all denied
Disallow: /

User-Agent: *
Allow: /
Disallow: /api/
Disallow: /admin/
Disallow: /*?amp;     …crawl-trap patterns (bot-protection.md)
Crawl-delay: 10
```

A token shared by several labels (`Googlebot` is both `GOOGLE_CRAWLER` and
`GOOGLE_CRAWLER_MOBILE`) is disallowed only when every label sharing it is
denied. AdsBot ignores `*` but obeys a group that names it, so a site that
denies Ads verification still reaches it.

## Deploying

Deploy Norse-API first: it validates the analytics `outcome`, and rejects
the new `busy` and `ip_rate_limited` from a Norse that is ahead of it (those
counts would be lost). The new `tenants.seo_bot_policy` column is
additive; until a site saves a policy it is `null`, the Default.

## Load limits and analytics

- **Per-bot minute limit** ([load-shedding.md](/docs/load-shedding.md)): a
  request whose User-Agent names a catalog bot (`botOfUserAgent`, longest
  token wins) is counted in that bot's own Redis bucket across all tenants
  (300 a minute for Google, Bing and link previews, 60 for the rest), on every page, and
  not in the tenant's bucket. Denied bots are limited too, before their 403.
- **Analytics** ([blocked-traffic-analytics.md](/docs/blocked-traffic-analytics.md)):
  outcomes `busy` (instance concurrency), `rate_limited` (Redis minute
  limit) and `ip_rate_limited` (Arcjet per-IP). The Crawler traffic widget
  shows each crawler's category from this catalog.

## Tests

- `tests/bot-policy.test.ts`: layers and presets, robots.txt and verdicts
  agree for every preset and sample overrides, shared tokens,
  `botOfUserAgent`, `applyBotPolicy` (policy denies an Arcjet-allowed bot,
  a tenant allowing `UNKNOWN_BOT`, print), and the per-bot minute buckets.
- `tests/arcjet.test.ts`: `detectBot` allows every category; print rules.
- `e2e/cms/bot-policy.spec.ts`: denying a bot in the editor changes its
  verdict and the robots.txt preview (read-only, never saved). Dev hosts
  always serve `Disallow: /`, so `/robots.txt` itself is covered by the
  unit tests, through the same `indexableRobotsRulesFor`.
