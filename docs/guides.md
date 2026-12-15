# Printable guides

Ready-made printable lists of local services, built from guide templates a
tenant admin defines in Payload. A visitor picks a guide, confirms their
area and downloads a fresh PDF, without signing in (HLC211 milestone 3,
"Configurable Prebuilt Templates").

Guides are not printable directories (`docs/printable-directories.md`):
those are built and branded by an organisation's signed-in user. Guides are
the 211's own and need no account.

Status: the CMS part, the Norse-API endpoint and the public app (Guides
page, home page section, guide dialog, share links) are built. The
ready-made guides job comes next; the UX proposal is in the "Printable
Guides — UX Proposal" doc.

## Resolving a guide

Norse-API's `POST /printable-guides/public/preview` (Norse-API
`docs/printable-guides.md`) takes a template's sections and searches, the
area and the locale, and returns each section's resources in the printable
directory preview shape. It stores nothing: templates stay in Payload. Every
source runs as a search in the area, sections are filled in order, a
resource is kept only in the first section that has it when
`removeDuplicates` is on, and each section's limit applies after that.
Client: `printableGuidesPublicApiClient` in `src/lib/api/clients.ts`.

## Where it's configured

Everything is hidden until a super-admin or support user turns on
**Resource Directory → Feature Flags → Enable Printable Guides**
(`featureFlags.enableGuides`).

### Resource Directory → Guides tab

| Field                                        | Default         | Meaning                                                                                          |
| -------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------ |
| `guides.homePlacement`                       | `below_topics`  | `below_topics`, `above_topics`, or `hidden` (Guides page and menu link only).                    |
| `guides.homeLayout`                          | `carousel`      | `carousel` (picture cards, three at a time, arrows and swipe) or `grid` (compact cards, all at once). |
| `guides.homeLimit`                           | 4               | Guides in the home page section: the ones ticked "Show on home page", else the first in order.   |
| `guides.showInHeaderMenu`                    | on              | Adds "Guides" to the header menu.                                                                |
| `guides.texts.heading` / `intro`             | empty           | Localized; the Guides page and home section use built-in text when empty.                        |
| `guides.texts.organizationLink`              | empty           | Localized text of the link to printable directories.                                             |
| `guides.showOrganizationLink`                | off             | Shows that link (needs printable directories on).                                                |
| `guides.regionSource`                        | `landing_pages` | Areas visitors can choose: the Landing Pages tab's regions, or `custom`.                         |
| `guides.regions`                             | empty           | The custom list, picked with the landing pages `RegionPickerField`.                              |

The tab starts with a summary of the tenant's guide templates
(`GuideTemplatesSummary`) linking to the collection.

The three texts are translated by the Resource Directory translation job
(`GUIDE_TEXT_PATHS` in `src/payload/jobs/translate.ts`, and
`AUTO_TRANSLATED_STRING_PATHS` for change detection). They sit in their own
`texts` group so the job saves only them. A text emptied in English is
emptied in every locale.

### Guide templates collection

`guide-templates` (admin group "Guides"), scoped to a tenant by the
multi-tenant plugin, `orderable` (drag rows in the list; the order is the
`_order` field). Access: super-admin, support and the tenant's admins.

| Field                  | Notes                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| `name`                 | Localized, required. Built around a situation or audience, e.g. "Keeping your home".          |
| `status`               | `draft` / `published`; only published guides are shown.                                      |
| `showOnHome`           | Picks the guides in the home page section.                                                    |
| `description`          | Localized, one line on the card.                                                              |
| `image`                | Optional `tenant-media` upload for the Guides page card.                                      |
| `removeDuplicates`     | On: a resource is listed only in the first section that has it.                              |
| `defaultMaxPerSection` | 25; a section's `maxResources` overrides it.                                                  |
| `sections[]`           | `heading` (localized, required), `description` (localized), `maxResources`, `sources[]`.      |
| `sections[].sources[]` | `label`, `queryType` (`taxonomy`/`text`), `query`, `kind` (`subtopic`/`suggestion`/`custom`), `ref`. |
| `readyMadeAreas`       | Counties and cities where the guide is listed ready to download (`RegionPickerField`).        |

No slug: templates are referenced by id.

**Adding sources.** Under each section, "Add sources" (`GuideSourcePicker`)
offers the same choices as Add topics on the Landing Pages tab: topic-card
subtopics, search suggestions (both from `listTopicSources`) or a custom
query. Each becomes a source row holding a copy of its search; the picker
is the only way to add rows (Payload's own add-row button is hidden), and
`kind` is read-only and `ref` hidden. A source copied from a subtopic or
suggestion shows a warning with "Re-copy from source" when its search
differs from the original's or the original is gone
(`GuideSourceStatus`, using `sourceStatus`); nothing changes by itself. The
Resource Directory is read once per tenant for all of them
(`useDirectorySources`).

**Translation.** Saving in English queues `translateGuideTemplate` (queue
`translation`) with the texts that changed: `name`, `description`, and each
section's `heading` and `description` by row id (`changedGuideTexts`). The
job translates them into the tenant's other locales with Google, protecting
template tags like the landing topic job, and saves each locale's sections
whole, keeping that locale's untouched texts (saving an array in one locale
replaces that locale's values in every row).
Afterwards it puts back the editor's `updatedAt` and deletes the versions
its updates created (`hideTranslationWrites`), unless someone saved
meanwhile: otherwise an open edit view shows "Document modified" on its next
edit, and every save would use one version per locale of the 50 kept.
So a template's `updatedAt` does not move when translations land: caches of
guide data must not use it alone as their key.

## Public app

Everything here needs `featureFlags.enableGuides`; `AppConfig.guides`
(`buildGuidesConfig` in `shared/utils/buildAppConfig.ts`) carries the flag,
the tab's settings and the texts in the page's locale, else English.

- **Guides page** `/{locale}/guides` (`[locale]/(rest)/guides/page.tsx`, 404
  when guides are off): heading, intro, every published guide as a picture
  card in the collection's order, and the organization link. `guides` is a
  reserved landing topic slug.
- **Home page**: `GuidesHomeSection`, above or below the topics
  (`homePlacement`; the new home layout has no topics, so it goes below the
  hero), as a carousel or a grid (`homeLayout`). It shows the guides ticked
  "Show on home page", else the first ones, up to `homeLimit`, and "See all
  guides" when there are more.
- **Header**: a "Guides" link when `showInHeaderMenu` is on.
- **Guide dialog** (`GuideDialog`): the visitor picks an area from the
  tenant's list (states, then counties and cities; remembered in
  `localStorage` as `guide-area`) and downloads the PDF. "Customize" shows
  the sections (all ticked) and the language of the guide (the page's by
  default). Making a guide takes a few seconds, shown as a loading state;
  then the dialog offers Download again, Print and Copy link. Print is only
  offered once the guide is made: a print window opened after the wait
  would be blocked as a popup.
- **Share links**: `/guides?guide=<template id>&area=<region id>` (any page
  with the provider) opens the dialog with that area; closing it drops the
  params.

`makeGuide` (`shared/serverActions/guides/makeGuide.ts`) makes a guide. It
runs `protectAction` with the `print` route (bot policy and the per-visitor
print rate limit) and takes the tenant from the request host, never from
the browser. It accepts only a published template of that tenant and one of
its listed areas, then calls Norse-API with the template's searches in the
chosen locale. The PDF is rendered in the browser with the printable
directory components (`PDFPrintableDirectory`, line listing): the guide
name and area on the cover and in the header, the site and date in the
footer, and empty sections left out (`guideToPdfData`).

Guide data reaches the app through the CMS bridge (`@/lib/cms/guides`,
`getGuides` and `getGuideTemplateForPreview`), served by the CMS internal
routes `/api/internal/guides/list` and `/api/internal/guides/template`
(`src/payload/services/guides.ts`). Searches never reach the browser.
Both read with `fallbackLocale: 'en'` (the CMS has fallback off), so a
guide whose translation hasn't landed yet shows and makes in English: an
empty section heading would make Norse-API answer 400.

## Caching

| Key                                         | Where                | How long | Cleared                                       |
| ------------------------------------------- | -------------------- | -------- | --------------------------------------------- |
| `guides:<tenant>:<locale>` (list and areas) | memory 1 min + Redis | 1 h      | on any guide template or Resource Directory save |
| `guide_template:<tenant>:<locale>:<id>`     | memory 1 min + Redis | 1 h      | same                                          |
| `guide_content:<tenant>:<locale>:<hash>`    | Redis                | 6 h      | never: the hash covers the searches, area and sections, so an edit makes a new key |

`clearGuidesCache` (`src/payload/services/guidesCache.ts`) runs from the
guide templates' `afterChange`/`afterDelete` hooks and the Resource
Directory's `revalidateCache`. Translations are saved through
`payload.update`, so they clear it too, even though they put back the
template's `updatedAt`.

## Code

- `src/payload/collections/ResourceDirectories/tabs/guides.ts` — the tab.
- `src/payload/collections/Guides/` — the collection and its admin components.
- `src/payload/jobs/translateGuideTemplate.ts` — the translation task.
- `src/payload/utilities/validateRegions.ts` — region list validation shared
  with the Landing Pages tab.
- `src/app/(app)/features/guides/` — the public app: components, view
  models (`lib/types.ts`), PDF data (`lib/guide-pdf-data.ts`), cached reads
  (`server/guides-data.ts`).
- `src/app/(app)/shared/serverActions/guides/makeGuide.ts` — makes a guide.
- `src/lib/cms/guides.ts`, `src/payload/services/guides.ts`,
  `src/app/(payload)/api/internal/guides/` — the CMS bridge.
- `public/locales/*/guides.json` — the strings (`npm run sync-translations`
  translates new English ones).
- `tests/guides-pdf-data.test.ts`.
- Migration `20261215_075400_printable_guides`.
