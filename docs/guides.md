# Printable guides

Ready-made printable lists of local services, built from guide templates a
tenant admin defines in Payload. A visitor picks a guide, confirms their
area and downloads a fresh PDF, without signing in (HLC211 milestone 3,
"Configurable Prebuilt Templates").

Guides are not printable directories (`docs/printable-directories.md`):
those are built and branded by an organisation's signed-in user. Guides are
the 211's own and need no account.

Status: the CMS part and the Norse-API endpoint are built. The public Guides
page, home page section, guide dialog and ready-made guides job come next;
the UX proposal is in the "Printable Guides — UX Proposal" doc.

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

## Code

- `src/payload/collections/ResourceDirectories/tabs/guides.ts` — the tab.
- `src/payload/collections/Guides/` — the collection and its admin components.
- `src/payload/jobs/translateGuideTemplate.ts` — the translation task.
- `src/payload/utilities/validateRegions.ts` — region list validation shared
  with the Landing Pages tab.
- Migration `20261214_110326_printable_guides`.
