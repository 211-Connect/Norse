# AI search live check

This check reads the public page of each AI tenant listed in `tenants.json`.
It confirms that the page embeds `searchEngine` `ai_classification` and the expected tenant id.
It uses plain HTTP only, because production blocks headless Chromium (Arcjet).

Why: WA211 ran with its CMS `searchEngine` set to `classic` for more than 10 days (2026-11-30) and nobody noticed (ISS-2889).

When a key is set, the check also calls `/search/predict` once per tenant. It expects a non-empty `scenario`.

## Turn it on

1. Set the repo variable `AI_SEARCH_LIVE_CHECK` to `on`. The schedule runs hourly. A manual run always works.
2. Set the repo variable `NORSE_API_BASE_URL`, for example `https://services.c211.io/norse-api/v1`.
3. Set the repo secret `AI_LIVE_CHECK_API_KEY` to a read-only key scoped to the listed tenants.

Without steps 2 and 3, the predict step is skipped with a warning.

## Change the tenant list

If a tenant turns AI off on purpose, edit `tenants.json` in the same change. Otherwise the check fails.

Run it locally: `node scripts/ai-search-live-check/check.mjs`
