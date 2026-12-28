# Public endpoint protection

Everything a browser can call directly on a public site, besides pages:
server actions and `/api` routes. The proxy (`src/proxy.ts`) does not run on
`/api`, so no login wall and no load limit applies there, and a server action
can be posted to any page. Each endpoint therefore checks the request itself,
through one guard.

## A `'use server'` file is a public API

Every export of a file starting with `'use server'` that a client component
imports is a `POST` endpoint anyone can call with any arguments. So:

- Code only the server calls never has the directive: `shared/services/*`,
  `expandShortUrl`, `getTenantApiKey`, `findTenantByHost`, ….
- An action is a small file under `shared/serverActions/` that validates its
  arguments, calls `guardAction`, then calls the service.
- `tests/public-endpoints.test.ts` lists every `'use server'` file with how it
  is protected. A new one fails the test until it is added there.

## The guard (`src/lib/public-endpoint/`)

`guardAction(...)` and `guardRoute(...)` run these checks in order. Nothing is
fetched for a refused request.

1. **Tenant.** Always the tenant of the `host` header. A tenant ID sent by the
   client must match it.
2. **Login wall.** On a tenant with `auth.requiresLogin`, a signed-out visitor
   passes only if a page listed in `access` is public
   (`auth.publicPages`). `any-public-page` is for the search box and the Share
   button, which are on every page. The session must belong to the same tenant.
3. **Limit** (`limits.ts`): fixed windows in Redis, per session cookie, per
   client IP, and for texts also per phone number and tenant. IP limits are
   generous, because a call center shares one address. MBOA visitors on the
   State network have no usable IP and are counted by session. While Redis is
   down each instance counts by itself. Requests of our e2e suite are exempt,
   except texts. The keys hold hashes only.
4. **Arcjet** ([bot-protection.md](/docs/bot-protection.md)), where the
   endpoint asks for it. It blocks only on enforced hosts and lets requests
   through on errors, so it is never the only protection of something that
   costs money.

A refused action returns `null`, never an empty list, so the page can tell a
refusal from "nothing found": local favorites and printing say they could not
load, and the browser keeps no refused autocomplete or place lookup
(`shared/lib/refused-lookup.ts`). A refused route answers `401` (login), `403`
(tenant, bot) or `429` (limit).

Every refusal is counted in `norse_endpoint_refusals_total` by `endpoint`,
`reason` (`tenant`, `login`, `limit`, `bot`) and `host`
([observability.md](/docs/observability.md)). Refused actions answer `200`, so
this is where a limit set too low shows.

| Endpoint | Limit | Arcjet | Also |
| --- | --- | --- | --- |
| `loadResources` (local favorites) | `resources` | `resource` | 100 ids |
| `loadResourceForPrint` | `print` | `print` | |
| `getPrintableDirectoryData` | `print` | `print` | 500 ids |
| `getPrintableDirectoryPublicPreview` | `print` | `print` | |
| `getFavoriteList` | `print` | `print` | |
| `makeGuide` | `print` | `print` | |
| `classifySearch`, `reRankSearch` | `ai` | `ai` | query and weight caps |
| `suggestSearch` | `suggestions`, uncached only | no | 500 characters |
| `forwardGeocode`, `reverseGeocode` | `geocode`, uncached only | no | length caps |
| `shortenUrl` | `shortUrl` | no | own hosts only |
| `POST /api/share/[tenantId]` | `sms` | `sms` | see "Texts" |
| `POST /api/resource-titles` | `resources` | `titles` | 100 ids |
| `GET /api/region-area` | `region` | no | |
| `GET /api/search-pins`, `/api/v2-search` | — | `pins`, `v2search` | |
| `POST /api/webhook` | `webhook` | no | see "Error alerts" |
| `POST /api/analytics/interactions` | none for now | no (billed per call) | 64 KB, 50 events; same-origin |

**Lists of resources are cut down before they reach the browser**
(`shared/utils/listResource.ts`): `loadResources`, `getFavoriteList` and the
saved list page send only the fields a card, map dot or PDF shows; the
directory previews and `makeGuide` only what their PDF prints. A new card
component or PDF field must be added there too. Whole records carry service
area outlines of up to 70 KB each, which made list pages of several MB and a
502 on mn.gov (ISS-3181). For the same reason the saved list page renders only
its first 10 cards on the server.

Norse-API leaves the outline out already: every call that loads many resources
asks for `view=list`. Only the resource page loads whole records.

**Autocomplete and geocoding do not ask Arcjet.** They run while a person
types, and Arcjet's limit of 60 requests per minute and IP is shared by all
covered pages: typing would get people blocked.

**Map outlines do not either.** An outline holds no directory data, and each
new area on the map would use up that same shared limit.

**Uncached only** (`uncached.ts`): the limit is counted just before the
upstream call, so cached places and terms are free. A refused lookup is never
cached. Server code calls the services directly and has no limit.

## Texts (SMS)

Each text costs the tenant money and carries its name. `POST
/api/share/[tenantId]` therefore:

- refuses requests a browser marks as coming from another site;
- rebuilds the text from a title and a link (`share-sms.ts`). The link must be
  on one of the tenant's hosts. A title that holds a link or a phone number is
  left out, and a long one is cut at 160 characters;
- accepts United States and Canadian numbers only, without the Caribbean +1
  area codes and 900;
- allows per hour 20 texts per session, 60 per IP
  (`SMS_MAX_PER_HOUR_PER_IP`), 5 per phone number and 300 per tenant
  (`SMS_MAX_PER_HOUR_PER_TENANT`);
- never logs the number, the text or the provider's message.

## Short links

`shortenUrl` accepts only links to the tenant's own hosts: its trusted domains,
the current host and `CUSTOM_AUTH_HOST`. `/share/[shortCode]` checks the stored
link again, as older ones were not checked: a link to any other host keeps its
path but stays on the current site. The deprecated
`/api/share/{tenant}/{id}` only redirects to `/share/{id}`.

## Error alerts

`POST /api/webhook` forwards a browser error to Discord. Only the message and
the page's address without its query come from the browser. The site's name,
icon and host come from the server. The message is shown as plain text and
cannot mention anyone.

## CMS actions

Actions the CMS admin calls (`src/payload/collections/**/actions`) go through
`getSignedInPayload()`: a signed-in CMS user, that user's access rules
(`overrideAccess: false`), `depth: 0`, and a `select` of the fields needed.
The Local API skips access rules by default, and a populated relation brings
the whole document with it.

The `sms` group and `analytics.apiKey` of a Site can be read by super admins
and support only.
