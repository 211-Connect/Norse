# Dev access gate

## Purpose

Keeps development deployments private. With the gate on, no directory page
renders until the visitor enters a code emailed to them. Who gets a code:

- **CMS users** of the host's tenant, plus super-admins and support (every
  tenant). Adding or removing a user's tenant in Payload (**Users**) gives or
  takes away access.
- **Dev site visitors**: people without a CMS account (partners, frontline
  staff testing the site) listed on the Site. See below.

Production never has the gate. It is per deployment, not per tenant.

## Where it is configured

| Variable                  | Where                                                           | Effect                                                                                                                                                                       |
| ------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEV_ACCESS_GATE_SECRET`  | public app (`norse-app`) of `norse-dev-search` and `norse-dev-search-mboa`, Run time | Turns the gate on. At least 32 characters (`openssl rand -hex 32`); unset or shorter = off. It also signs the access cookie, so changing it signs everyone out. |
| `ARCJET_E2E_BYPASS_TOKEN` | the same apps, and the repository Actions secret                | Lets the e2e suite through (see "E2E tests"). Same value as on production.                                                                                                    |

The CMS needs neither: it only sends the email (with `SENDGRID_API_KEY`).

### Dev site visitors (Payload)

**Sites → (a Site) → Development site access → Dev site visitors**: email
addresses (and an optional note) of people outside the CMS who may open this
Site's development site. Super-admins, support and the Site's tenant admins
can see and edit it (`tenantAdminOfThisSiteFieldAccess` in
`src/payload/collections/Tenants/access/tenantAdminField.ts`); tenant editors
cannot. Addresses are stored lower-cased. The list does nothing on the live
site, and a visitor gets no CMS account or CMS access.

## How it works

1. **Proxy** (`src/lib/dev-access/gate.ts`, called from `src/proxy.ts` right
   after the crawl trap and the repeated-locale redirect, before the tenant
   lookup). A page request without a valid grant cookie (`norse_dev_access`)
   for this host goes to `/dev-access?redirect=<path>` (with the base path, so
   `/adresources/dev-access/` on MBOA). The cookie is checked with
   HMAC-SHA256 in process: no network call per page, and the gate holds when
   the CMS is down. Exceptions: the gate page itself (`/dev-access`,
   `/<locale>/dev-access`) and requests with the e2e bypass header.
2. **Page** (`src/app/(app)/[locale]/(rest)/dev-access/`). Email, then a
   6-digit code. English only, `noindex`, a 404 where the gate is off. After
   the code, a full page load to the `redirect` target (same site only,
   `safeRedirectPath`).
3. **`POST /api/dev-access/request-code`** `{ email }`. Finds the tenant by
   host (`getTenantByHost`), makes a code and asks the CMS to send it through
   `@/lib/cms/dev-access` → `POST /api/internal/dev-access/send-code`
   (`src/payload/services/devAccessCode.ts`). The CMS looks the address up in
   **Users** (`mayOpenDevSite`) and, failing that, in the Site's dev site
   visitors (`isDevSiteVisitor`), emails the code only on a match, then
   answers `{ sent }` (the log's `dev_access_code_sent` says `via`:
   `cms_user` or `visitor_list`). The app keeps an HMAC of the code in Redis only when it
   was sent. The browser always gets the same `{ ok: true }`, so the form
   tells nobody who has access.
4. **`POST /api/dev-access/verify-code`** `{ email, code }`. On a match, sets
   the grant cookie: `{ email, host, expiresAt }`, signed, `httpOnly`,
   `SameSite=Lax`, 7 days.

### Limits (`src/lib/dev-access/config.ts`)

| What                                  | Limit                                                  |
| ------------------------------------- | ------------------------------------------------------ |
| A code                                | 10 minutes, once; a new code replaces it                |
| Wrong guesses per address and host    | 5 per 10 minutes; a new code does not reset them       |
| Codes per address (all hosts)         | 5 per 15 minutes                                       |
| Requests (both routes) per IP and host| 30 per 15 minutes                                      |
| A grant                               | 7 days, for the host it was issued on                  |

Counters and codes live in Redis (db 0, keys `dev_access:*`). Without Redis
both routes answer 503 and nobody new gets in; existing grants keep working.

### What it does not cover

- **Removing access is not immediate.** A grant is not checked against
  Payload again: someone removed from a tenant or from the visitors list
  keeps access until the cookie expires (7 days). To sign everyone out, change `DEV_ACCESS_GATE_SECRET`.
- **Not behind the gate**: everything the proxy matcher skips: `/api/*`
  (search pins, share, …), `/admin` (Payload's own login), `/_next/*`,
  `robots.txt`, `sitemap.xml` and `/sitemaps/*`. Norse-API is a separate
  service and is not affected.
- **Local development**: without `SENDGRID_API_KEY` the CMS logs the code
  (`dev_access_code_not_emailed`) instead of emailing it. A deployed CMS
  (`NODE_ENV=production`) without it refuses instead, so codes never reach
  the logs: every request for a code answers 503.

## E2E tests

- **Getting through**: every spec's `test` (`e2e/helpers`) sends
  `x-norse-e2e-bypass: $ARCJET_E2E_BYPASS_TOKEN` to the tenant's own hosts
  where the gate is expected, from its browser context and its `request`
  fixture. Specs that open their own contexts use `newBypassContext`. The
  proxy lets such requests through (`isE2eBypassValue`, the same check as
  Arcjet's). Where the gate is expected and the variable is missing, each test
  fails at once naming it.
- **Where the gate is expected**: `isDevAccessGateExpected()` in
  `e2e/fixtures/tenants.ts`: every dev host, not production, not a local
  server. `E2E_DEV_ACCESS_GATE=1|0` overrides it (e.g. a local server started
  with the secret).
- **Testing the gate**: `e2e/dev-access-gate.spec.ts` (project
  `dev-access-gate`) opens browser contexts with no bypass: a page goes to the
  gate and keeps the `redirect`; an address without access gets the code step
  and a wrong code is refused; a forged cookie does not open the site; the API
  refuses a cross-site request; and a context with the bypass gets the site.
  A real code is not tested: it is emailed and the suite has no inbox.
- Unit tests: `tests/dev-access.test.ts` (cookie signing, code checks, paths,
  who may open a site, dev site visitors and who may edit them).

## Rollout

1. Set `ARCJET_E2E_BYPASS_TOKEN` (the production value) on `norse-dev-search`
   and `norse-dev-search-mboa` before or with the release, or the dev e2e
   runs stop at the gate.
2. Set `DEV_ACCESS_GATE_SECRET` on the same two apps' `norse-app` component.
3. Check: a private window on a dev host shows the gate; a CMS user of that
   tenant gets a code and lands on the page they opened.

To switch the gate off, unset `DEV_ACCESS_GATE_SECRET`.
