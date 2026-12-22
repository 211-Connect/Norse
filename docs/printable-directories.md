# Printable Directories

## Goal

Printable Directories let authorized users create curated, branded, printable brochures of 211 resources using dynamic section sources (queries, favorites, explicit resource IDs) instead of manually adding one resource at a time.

## Product Scope (MVP)

- Tenant-gated feature via Payload feature flag.
- Tenant access allowlist in Payload (emails + domains).
- Directory definitions persisted in Norse API (NestJS + MongoDB).
- Section source types:
  - saved queries
  - favorites list references
  - explicit resource IDs
- Client-side PDF generation in Norse using existing React-PDF components.
- Localized section/description content with English fallback.

## Why API-first

- Directory content is user-managed operational data, not static CMS content.
- OpenAPI is already the source of truth in this codebase.
- Generated SDK avoids duplicate handwritten request/response types.

## High-Level Architecture

- Payload CMS (tenant config only)
  - `featureFlags.enablePrintableDirectories` (super-admin/support only)
  - `printableDirectories` tab, hidden until the flag is on: access mode,
    allow-lists, user groups (see
    "Access control" below); automatic translation limits and the usage
    table (super-admins and support only; see
    [translation-usage.md](./translation-usage.md))
- Norse API (directory domain model + CRUD + preview resolution)
- Norse Next.js frontend (list/detail/edit/save-query UX + PDF preview/download/print)

## Data Model (API)

### PrintableDirectory

- `id`
- `tenantId`
- `ownerUserId`
- `name`
- `slug` — public share slug (anyone with it can download the PDF)
- `accessPolicy` — `private | shared-read | shared-edit`, for other signed-in users
- `primaryLanguage` — set at creation, immutable
- `locales` — the languages the directory is offered in, primary always
  included; stored and editable (older directories without a stored list get
  it derived from content)
- `logoUrl` — the directory's logo for header and footer (null: site logo)
- `cover` (title, description, primaryColor, layoutType, optional cover images)
- `header` (layout, text)
- `footer` (layout, text)
- `sections[]`
- `createdAt`, `updatedAt`

Every localized field is `{ values, autoTranslatedLocales }` (see
"Localization & automatic translation").

Resource layout and booklet layout are not stored: they are print-time
choices (ADR 0002).

### PrintableDirectorySection

- `id`
- `directoryId`
- `order`
- `heading`
- `description` (localized)
- `maxResources`
- `sources[]`

### SectionSource

- `id`
- `sectionId`
- `order`
- `type`: `query | favorites_list | resource_ids`
- `query` payload for saved search params and title metadata
- `favoritesListId`
- `resourceIds[]`

## Core Flows

### Directory List

- Route: localized page under app shell (`/directories`).
- Visible only to users with basic access (see "Access control").
- Header link (`shouldShowPrintableDirectoriesLink()`): shown to users with
  basic access, and, in the `everyone` access mode, to everyone, signed in
  or not, so the feature is easy to find. A signed-out user who clicks it is
  sent to sign in (the page redirects with `redirect=/directories`) and
  lands on the list afterwards. In `allowlist` mode the link stays hidden
  until a user on the allow-list signs in.
- Supports search by directory name and the creation wizard.

### Creation wizard

`CreateDirectoryWizard` (`components/create-directory-wizard.tsx`), titled
"New Printable Directory", two steps:

- **Step 1 — General info**: name, plus the access policy (default
  `private`, each option explained). The access policy is hidden entirely in
  `everyone` access mode, both here and on the detail page.
- **Step 2 — Data** (optional): a "Query" autocomplete (suggestions,
  categories and taxonomies, as in the search dialog; typed text without a
  suggestion becomes a text search) and a "Default location". The query
  creates at most one section with one query source, which has no location
  of its own. The location becomes the directory's `defaultQueryConfig`
  (clearing it to "Everywhere" means none; an area also stores its
  `regionId`, and the radius is miles past its outline, see
  [area-search.md](/docs/area-search.md#printable-directories)), used by every query source
  without a location — in the PDF (Norse API) and in the source's "Go to
  search results" link (`withDefaultQueryParams()`). No filters and no
  favorites lists here; both are available later.
- Names need at least 3 characters (`isDirectoryNameValid()`), in the
  wizard and in the edit and clone dialogs; a typed share URL needs at least
  3 letters or numbers. The API rejects slugs shorter than 3.
- The slug is the slugified name (`baseSlugFromName()`, capped at 110
  characters); a name with fewer than 3 Latin letters or digits, such as one
  in another script, gets `directory` instead. When it is taken,
  `withUniqueSlugRetry()` retries with a random 4-digit suffix.
- `createPrintableDirectory` sets `locales` (every tenant language for users
  with `automaticTranslation`, the primary language otherwise) and applies
  the defaults on the server: cover title = name, header = website + logo +
  date, footer = disclaimer only, in each language from the app's own
  translations. Applying them server-side means they don't need the premium
  capabilities that editing those parts does.
- On success the user lands on the new directory.

The suggestion lists render inline and float over the dialog
(`FLOATING_LISTBOX_CLASSNAME`, `overflow-visible` on the dialog), and
`keepDialogOpenWhileAutocompleteIsOpen` lets the first Escape close an open
list instead of the wizard. Both fields show a loading spinner while
suggestions are on their way.

### Directory Detail

- **General info**: name, Share URL (an uneditable base URL followed by the
  editable slug; a taken slug is reported, not auto-suffixed, because the
  user chose it; with a copy button), languages (checkboxes; the primary
  language is fixed), access policy, default location and default radius (for an area, miles past its
  outline, at most 100; blank is "Area only"). An area default location shows
  a "Region search" badge here, in the edit dialog and in the create wizard.
- **Cover**: title and description (basic); front/back images (Cover
  Customization; hidden without it). Primary color and cover layout type are
  hidden until more cover layouts exist.
- **Header / footer**: layout and text (Custom Headers & Footers);
  without it the card shows only the layout. A footer whose only item is
  the disclaimer prints it full-width. The text, or else the middle one of
  three items (e.g. Website · Logo · Date), is centered on the page
  whatever the width of the items beside it.
- **Logo** (general info; Logo Upload): one image per directory
  (`logoUrl`), printed wherever the header or footer layout includes "Logo".
  Without one, the site logo is used. Without the capability the logo isn't
  shown or editable.
- **Images**: cover images and the logo are uploaded to the tenant's
  media by `uploadPrintableDirectoryImage` (`kind`: `cover` needs Cover
  Customization, `logo` needs Logo Upload), then saved on the directory
  like any other field. Only PNG, JPEG and SVG are accepted
  (`DIRECTORY_IMAGE_MIME_TYPES`): the formats `@react-pdf/renderer` can
  draw; others would silently drop out of the PDF. Shared UI: `DirectoryImageField` /
  `DirectoryImageThumbnail`.
- **Sections and sources**: heading, description, max resources (default
  100, always editable); create,
  delete, reorder sources.
- **Clone**: copies the languages and what the user could have authored
  themselves; the header/footer options are hidden without Custom Headers &
  Footers.

### Save Query as Section Source

- On search page, add action next to print button.
- Modal allows:
  - pick/create directory
  - pick/create section
  - save current search params as query source

### Search page directory context (edit / add from a directory)

"Go to search results" on the detail page opens `/search` with URL params
that put the search page into directory context
(`PRINTABLE_DIRECTORY_CONTEXT_PARAMS` in
`shared/utils/printableDirectorySearchContext.ts`):

| Entry point                        | Params                     | Mode           |
| ---------------------------------- | -------------------------- | -------------- |
| A query source's button            | `pdid`, `pdsid`, `pdsrcid` | edit source    |
| An empty section's button          | `pdid`, `pdsid`            | add to section |

- `usePrintableDirectorySearchContext()` loads the directory and resolves
  the section and source. Unresolvable params (deleted section, no access)
  give no context; a missing or non-query source falls back to add mode.
- `PrintableDirectoryContextBanner` (top of the results column) says which
  section/source Save targets, links back to the directory, and has an ✕
  that drops the params — Save then behaves normally (pick any directory
  and section).
- In context, Save skips the directory/section pickers. Edit mode's button
  reads "Update search", calls `updatePrintableDirectoryQuerySource`, and
  is shown even with 0 results; add mode creates a source in that section.
  Both return to the directory on success.
- The source link fills in the directory's default location
  (`withDefaultQueryParams()`) and passes the source's title as
  `query_label`, so the search page shows e.g. the taxonomy name rather
  than its code. When the search's location still equals it
  (`matchesDefaultLocation()`: for an area, the same Region and the same
  miles past it), "include search location" starts unchecked so the saved
  source keeps following the default. The radius is part of the location:
  an area search saves `distance` too, `0` for "Area only", so the source
  overrides the default radius as well.
- The URL is the only state, so the context survives refresh and back.
  Filters, sort, pagination and the language switcher keep unknown params;
  a new search from the search dialog rebuilds the URL from scratch, so
  `useNavigateClassicSearch` and `useNavigateAiSearch` carry the params over
  with `withPrintableDirectoryContext()`. On `ai_classification` tenants a
  saved free-text source has no `taxonomy`, so its link goes through the
  legacy-link redirect (`handleLegacyDeepLinks`), which re-predicts the
  taxonomies and also carries the context params over.
- The saved query never includes the context params or the search's label
  (that is the source's title): `ResultsSection` copies only known search
  keys with a value, and `toQuerySourceParams()` (used by both
  `createPrintableDirectorySource` and `updatePrintableDirectoryQuerySource`)
  keeps only the search keys, including `organization_id` for an
  organization search (titled with the organization's name). On update the
  source keeps its title while its `query` and `organization_id` are
  unchanged.
- The favorites page reads `pdid`/`pdsid` only to preselect the Save
  dialog; it has no banner.

### PDF Preview / Download / Print

- Resolve fresh resources server-side from API at preview time.
- Transform to existing printable directory PDF view model in Norse.
- Use existing React-PDF rendering path for preview/download/print.
- Print opens its tab on the click (`openPrintWindow`), with a waiting message,
  then shows the PDF there (`openPdfDocument`). Browsers allow a popup only for
  about 5 seconds after a click, and a long list takes longer to load and
  render. This holds for every print button: favorites, search results, a
  resource, printable directories and guides.
- Template, font size and booklet layout are chosen in the print/share
  dialog. Booklet layout is offered only where the caller supplies
  `postProcessBlob` (printable directories), not in the search, favorites
  or resource print dialogs. Share links carry it as `pdBooklet`.
- Selectable languages are exactly `directory.locales`, for everyone; there
  is no capability check at print time.
- Resource headers (`getDisplayTitleAndSubtitle` in
  `shared/components/directory-print/pdf-print-primitives.tsx`): the title is
  always the full resource name, never shortened. The service name is shown
  below it only when the name does not already contain it (case- and
  whitespace-insensitive). Tenants compose names differently ("Org – Service",
  "Service offered by Org", translated variants), so cutting the service name
  out of the title would leave fragments like "offered by Org".

## Access control

Tenant-level rules are enforced in Norse, not in the Norse API (ADR 0001).
Per-directory `accessPolicy` is enforced by the API.

1. **Feature flag** — `featureFlags.enablePrintableDirectories`, editable by
   super-admins and support only.
2. **Basic access** — `printableDirectories.accessMode`:
   - `everyone`: every signed-in user of the tenant ("public users");
   - `allowlist`: only `allowedEmails` / `allowedDomains`.
3. **User groups** — `printableDirectories.userGroups`: named groups matched
   by email or domain. A user's capabilities are the union of every group
   they match. Groups only add premium capabilities to basic access.
4. **Capabilities**:

   | Capability | What it unlocks |
   | --- | --- |
   | `coverCustomization` | Cover images (and primary color / layout type) |
   | `customHeadersFooters` | Editing header and footer layout and text |
   | `automaticTranslation` | Machine translation into the directory's languages on save, within monthly limits; see [translation-usage.md](./translation-usage.md) |
   | `logoUpload` | The directory logo (`logoUrl`), used in header and footer |
   | `scheduledPdfDelivery` | Emailing the directory's PDF on a schedule; see [scheduled-pdf-delivery.md](./scheduled-pdf-delivery.md) |

   Basic (always allowed with basic access): name, share URL, languages,
   access policy, default location, cover title and description, sections
   and sources, printing, sharing.

Implementation:

- `canAccessPrintableDirectories.ts` — pure rules for basic access and
  capabilities (`getPrintableDirectoryViewerAccess()`), shared by server and
  client.
- `usePrintableDirectoryAccess()` / `usePrintableDirectoryCapability()` —
  client hooks applying those rules to the session's email; UI gating only.
  Because they run in the browser, the allow-lists and user groups are part
  of the client app config.
- `printableDirectoryServerAccess.ts` — `getPrintableDirectoryServerAccess()`
  is called by every printable directory server action. It returns `null`
  without basic access, or when the client-supplied tenant id doesn't match
  the request host's tenant. `getRequiredUpdateCapabilities()` lists the
  capabilities an update needs; `updatePrintableDirectory` rejects the update
  with `forbidden` if one is missing (`createPrintableDirectory` checks the
  logo too).
- `printableDirectoryMutations.ts` — server-only helpers (no access checks
  of their own) for updates, auto-translation and defaults.
  Kept out of `'use server'` files so they can't be called from the browser.

## Localization & automatic translation

- `primaryLanguage` is the creator's UI language and never changes. Edits
  happen in the primary language.
- **Languages** are a directory setting: `locales`, edited in the general
  info dialog and shown in the general info card. The primary language is
  always included. Printing and sharing offer exactly `locales`.
- `LocalizedFieldTable` has one row per directory language, primary
  first. Collapsed (the default) it shows only the primary language and the
  current UI language; "Show N more languages" expands the rest. There is no
  per-field "add language": the languages are a directory setting.
  - With `automaticTranslation`, empty languages are machine-translated on
    save and marked "Machine translated" until someone edits them.
  - Without it, languages are typed by hand.
- **Provenance** — each localized field carries `autoTranslatedLocales`. The
  API stores exactly what the client sends, so the client maintains it:
  `toLocalizedValues()` keeps it, and the table removes a language from it
  as soon as the user types in that language (it becomes human-edited and
  protected).
- **Auto-translate on save** — for users with `automaticTranslation`,
  `updatePrintableDirectory` (cover, header, footer),
  `createPrintableDirectorySection` and `updatePrintableDirectorySection`
  save first, then translate into every directory language that is missing
  or machine-translated, and write the result in a second update before
  resolving (synchronous; ADR 0003). Changing `locales` translates the whole
  directory, sections included, so added languages get content. Human-edited
  languages are never overwritten. When the primary text is cleared, its
  machine translations are removed. A translation failure never fails the
  save; when translating the whole directory, a section that fails is
  logged and skipped, and the sections already translated are kept.
- **Metering and limits**: every auto-translation is metered per tenant and
  user in billed characters. It is skipped, without failing the save, once
  the user's quota or the tenant's monthly cap is reached. Every localized
  value is capped at 200 characters (title, heading) or 2,000 (description,
  header/footer text). See [translation-usage.md](./translation-usage.md).
- `translationService.batchTranslate()`/`translate()` accept a `sourceLocale`
  (default `'en'`); non-English sources get their own cache key shape.

Known gap: if a user without `automaticTranslation` edits the primary text
of a directory that has machine translations, those translations go stale
until a premium user saves the field again.

## Limits and Safety

- Enforce per-section `maxResources`.
- Enforce directory-level total cap for PDF generation.
- Return partial warnings when source resolution fails for some resources.

## Rollout Plan

1. Payload config fields + app config mapping.
2. NestJS OpenAPI contracts + CRUD + preview resolve endpoint.
3. Regenerate SDK in Norse.
4. Build list/detail/save-query/edit-query flows.
5. Wire preview/download/print using existing PDF components.
6. Add focused tests and tenant-level validation.