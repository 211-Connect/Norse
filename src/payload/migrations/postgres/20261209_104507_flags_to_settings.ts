import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres';

/**
 * Display feature flags become settings on the tab they belong to, and two
 * flags become layout configuration (see docs/custom-attributes.md):
 *
 * - `showSearchAndResourceServiceName` is gone: the "Service Name" row in a
 *   layout is the only switch. It is no longer in the default layouts, so a
 *   directory that had the flag on and no custom layout gets the old default
 *   layout written out as its custom layout, and rows a directory had in its
 *   custom layouts while the flag was off (hidden until now) are removed. The
 *   flag's other job, the "Provider Name" sort, is
 *   `search.searchSettings.providerNameSort`.
 * - `turnResourceCardTaxonomiesIntoLinks` is gone: "Taxonomies (no links)"
 *   (`categoriesPlain`) is a layout item. A directory with the flag off and no
 *   custom layout gets the old default written out here; its `categories`
 *   rows become `categoriesPlain` in the destructive migration, because
 *   Postgres can't use an enum value in the transaction that added it.
 * - `showPrintButton` had no readers.
 *
 * Additive only: the old `feature_flags_*` columns stay for the running
 * release and are dropped after release by
 * `destructive/20261209_104507_flags_to_settings_destructive.ts`.
 */

/** Old default layouts, frozen as they were before this migration. */
const OLD_DEFAULT_RESOURCE = {
  left_col: [
    {
      isCard: true,
      items: [
        'badges',
        'resourceName',
        'serviceName',
        'address',
        'transportation',
        'accessibility',
        'eligibility',
        'requiredDocuments',
        'hours',
        'separator',
        'phoneNumbers',
        'website',
        'organizationUrl',
        'email',
        'separator',
        'languages',
        'interpretationServices',
        'applicationProcess',
        'fees',
        'serviceArea',
      ],
    },
    { isCard: true, items: ['facets'] },
  ],
  right_col: [
    { isCard: true, items: ['description', 'lastAssured', 'categories'] },
    { isCard: false, items: ['map'] },
    { isCard: false, items: ['getDirections'] },
    { isCard: true, items: ['organization'] },
  ],
} as const;

const OLD_DEFAULT_CARD = [
  'badges',
  'resourceName',
  'serviceName',
  'address',
  'phone',
  'website',
  'description',
  'categories',
  'separator',
  'actionButtons',
] as const;

/** Payload array row ids are 24 hex characters. */
const NEW_ID = `substr(md5(random()::text || clock_timestamp()::text), 1, 24)`;

/** Directories whose look depends on a flag that a default layout can't express. */
const NEEDS_LAYOUT = `(COALESCE(r.feature_flags_show_search_and_resource_service_name, false)
  OR NOT COALESCE(r.feature_flags_turn_resource_card_taxonomies_into_links, true))`;

function values(items: readonly string[]): string {
  return items.map((id, i) => `(${i + 1}, '${id}')`).join(', ');
}

function writeResourceDefault(): string {
  const groups = (['left_col', 'right_col'] as const).flatMap((table) =>
    OLD_DEFAULT_RESOURCE[table].map(
      (group, index) => `
    WITH g AS (
      INSERT INTO "${table}" (_order, _parent_id, id, is_card)
      SELECT ${index + 1}, r.id, ${NEW_ID}, ${group.isCard}
      FROM rds r
      WHERE NOT COALESCE(r.resource_use_custom_layout, false) AND ${NEEDS_LAYOUT}
      RETURNING id
    )
    INSERT INTO "${table}_items" (_order, _parent_id, id, component_id)
    SELECT v.o, g.id, ${NEW_ID}, v.c::"enum_${table}_items_component_id"
    FROM g CROSS JOIN (VALUES ${values(group.items)}) AS v(o, c);`,
    ),
  );
  return `
    DELETE FROM left_col c USING rds r
    WHERE c._parent_id = r.id
      AND NOT COALESCE(r.resource_use_custom_layout, false) AND ${NEEDS_LAYOUT};
    DELETE FROM right_col c USING rds r
    WHERE c._parent_id = r.id
      AND NOT COALESCE(r.resource_use_custom_layout, false) AND ${NEEDS_LAYOUT};
    ${groups.join('\n')}
    UPDATE rds r SET resource_use_custom_layout = true
    WHERE NOT COALESCE(r.resource_use_custom_layout, false) AND ${NEEDS_LAYOUT};`;
}

function writeCardDefault(): string {
  return `
    DELETE FROM rds_search_card_layout l USING rds r
    WHERE l._parent_id = r.id
      AND NOT COALESCE(r.search_use_custom_card_layout, false) AND ${NEEDS_LAYOUT};
    INSERT INTO rds_search_card_layout (_order, _parent_id, id, component_id)
    SELECT v.o, r.id, ${NEW_ID}, v.c::"enum_rds_search_card_layout_component_id"
    FROM rds r CROSS JOIN (VALUES ${values(OLD_DEFAULT_CARD)}) AS v(o, c)
    WHERE NOT COALESCE(r.search_use_custom_card_layout, false) AND ${NEEDS_LAYOUT};
    UPDATE rds r SET search_use_custom_card_layout = true
    WHERE NOT COALESCE(r.search_use_custom_card_layout, false) AND ${NEEDS_LAYOUT};`;
}

/** Service Name rows were hidden while the flag was off; now they would show. */
const DROP_HIDDEN_SERVICE_NAME = `
    DELETE FROM left_col_items i USING left_col c, rds r
    WHERE i._parent_id = c.id AND c._parent_id = r.id
      AND i.component_id = 'serviceName'
      AND NOT COALESCE(r.feature_flags_show_search_and_resource_service_name, false);
    DELETE FROM right_col_items i USING right_col c, rds r
    WHERE i._parent_id = c.id AND c._parent_id = r.id
      AND i.component_id = 'serviceName'
      AND NOT COALESCE(r.feature_flags_show_search_and_resource_service_name, false);
    DELETE FROM rds_search_card_layout l USING rds r
    WHERE l._parent_id = r.id
      AND l.component_id = 'serviceName'
      AND NOT COALESCE(r.feature_flags_show_search_and_resource_service_name, false);
    DELETE FROM left_col c
    WHERE NOT EXISTS (SELECT 1 FROM left_col_items i WHERE i._parent_id = c.id);
    DELETE FROM right_col c
    WHERE NOT EXISTS (SELECT 1 FROM right_col_items i WHERE i._parent_id = c.id);`;

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TYPE "public"."enum_left_col_items_component_id"
    ADD VALUE 'categoriesPlain' BEFORE 'lastAssured';

    ALTER TYPE "public"."enum_right_col_items_component_id"
    ADD VALUE 'categoriesPlain' BEFORE 'lastAssured';

    ALTER TYPE "public"."enum_rds_search_card_layout_component_id"
    ADD VALUE 'categoriesPlain' BEFORE 'actionButtons';

    ALTER TYPE "public"."enum__left_col_v_items_component_id"
    ADD VALUE 'categoriesPlain' BEFORE 'lastAssured';

    ALTER TYPE "public"."enum__right_col_v_items_component_id"
    ADD VALUE 'categoriesPlain' BEFORE 'lastAssured';

    ALTER TYPE "public"."enum__rds_v_version_search_card_layout_component_id"
    ADD VALUE 'categoriesPlain' BEFORE 'actionButtons';

    ALTER TABLE "rds"
    ADD COLUMN "brand_show_home_page_tour" boolean DEFAULT FALSE;

    ALTER TABLE "rds"
    ADD COLUMN "header_show_feedback_button" boolean DEFAULT FALSE;

    ALTER TABLE "rds"
    ADD COLUMN "resource_show_feedback_button" boolean DEFAULT TRUE;

    ALTER TABLE "rds"
    ADD COLUMN "search_search_settings_provider_name_sort" boolean DEFAULT FALSE;

    ALTER TABLE "rds"
    ADD COLUMN "search_search_bar_show_taxonomy_badge" boolean DEFAULT FALSE;

    ALTER TABLE "rds"
    ADD COLUMN "search_search_bar_show_organization_location_badge" boolean DEFAULT FALSE;

    ALTER TABLE "rds"
    ADD COLUMN "search_search_bar_show_my_location_button_on_desktop" boolean DEFAULT FALSE;

    ALTER TABLE "rds"
    ADD COLUMN "search_show_age_filter" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_brand_show_home_page_tour" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_header_show_feedback_button" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_resource_show_feedback_button" boolean DEFAULT TRUE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_search_search_settings_provider_name_sort" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_search_search_bar_show_taxonomy_badge" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_search_search_bar_show_organization_location_badge" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_search_search_bar_show_my_location_button_on_desktop" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_search_show_age_filter" boolean DEFAULT FALSE;
  `);

  await db.execute(
    sql.raw(`
    UPDATE rds SET
      "brand_show_home_page_tour" = COALESCE("feature_flags_show_home_page_tour", false),
      "header_show_feedback_button" = COALESCE("feature_flags_show_feedback_button_global", false),
      "resource_show_feedback_button" = COALESCE("feature_flags_show_feedback_button_on_resource_pages", false),
      "search_search_settings_provider_name_sort" = COALESCE("feature_flags_show_search_and_resource_service_name", false),
      "search_search_bar_show_taxonomy_badge" = COALESCE("feature_flags_show_suggestion_list_taxonomy_badge", false),
      "search_search_bar_show_organization_location_badge" = COALESCE("feature_flags_show_organization_location_badge", false),
      "search_search_bar_show_my_location_button_on_desktop" = COALESCE("feature_flags_show_use_my_location_button_on_desktop", false),
      "search_show_age_filter" = COALESCE("feature_flags_show_age_filter", false);
    UPDATE _rds_v SET
      "version_brand_show_home_page_tour" = COALESCE("version_feature_flags_show_home_page_tour", false),
      "version_header_show_feedback_button" = COALESCE("version_feature_flags_show_feedback_button_global", false),
      "version_resource_show_feedback_button" = COALESCE("version_feature_flags_show_feedback_button_on_resource_pages", false),
      "version_search_search_settings_provider_name_sort" = COALESCE("version_feature_flags_show_search_and_resource_service_name", false),
      "version_search_search_bar_show_taxonomy_badge" = COALESCE("version_feature_flags_show_suggestion_list_taxonomy_badge", false),
      "version_search_search_bar_show_organization_location_badge" = COALESCE("version_feature_flags_show_organization_location_badge", false),
      "version_search_search_bar_show_my_location_button_on_desktop" = COALESCE("version_feature_flags_show_use_my_location_button_on_desktop", false),
      "version_search_show_age_filter" = COALESCE("version_feature_flags_show_age_filter", false);
    ${writeResourceDefault()}
    ${writeCardDefault()}
    ${DROP_HIDDEN_SERVICE_NAME}
  `),
  );
}

/**
 * Layouts written out or trimmed by `up` stay as they are: with the old
 * columns still in place the old release shows them the same way.
 */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    UPDATE left_col_items
    SET
      component_id = 'categories'
    WHERE
      component_id = 'categoriesPlain';

    UPDATE right_col_items
    SET
      component_id = 'categories'
    WHERE
      component_id = 'categoriesPlain';

    UPDATE rds_search_card_layout
    SET
      component_id = 'categories'
    WHERE
      component_id = 'categoriesPlain';

    UPDATE _left_col_v_items
    SET
      component_id = 'categories'
    WHERE
      component_id = 'categoriesPlain';

    UPDATE _right_col_v_items
    SET
      component_id = 'categories'
    WHERE
      component_id = 'categoriesPlain';

    UPDATE _rds_v_version_search_card_layout
    SET
      component_id = 'categories'
    WHERE
      component_id = 'categoriesPlain';

    ALTER TABLE "left_col_items"
    ALTER COLUMN "component_id"
    SET DATA TYPE text;

    DROP TYPE "public"."enum_left_col_items_component_id";

    CREATE TYPE "public"."enum_left_col_items_component_id" AS ENUM(
      'badges',
      'resourceName',
      'serviceName',
      'locationName',
      'locationNameSubtitle',
      'organizationAlternateName',
      'organizationAlternateNameSubtitle',
      'address',
      'transportation',
      'accessibility',
      'eligibility',
      'requiredDocuments',
      'hours',
      'contacts',
      'phoneNumbers',
      'website',
      'organizationUrl',
      'email',
      'languages',
      'interpretationServices',
      'applicationProcess',
      'fees',
      'serviceArea',
      'description',
      'categories',
      'lastAssured',
      'attribution',
      'map',
      'getDirections',
      'organization',
      'organizationName',
      'organizationNameAndAlternateName',
      'organizationNameAndDescription',
      'quality',
      'alert',
      'facets',
      'separator',
      'customAttribute'
    );

    ALTER TABLE "left_col_items"
    ALTER COLUMN "component_id"
    SET DATA TYPE "public"."enum_left_col_items_component_id" USING "component_id"::"public"."enum_left_col_items_component_id";

    ALTER TABLE "right_col_items"
    ALTER COLUMN "component_id"
    SET DATA TYPE text;

    DROP TYPE "public"."enum_right_col_items_component_id";

    CREATE TYPE "public"."enum_right_col_items_component_id" AS ENUM(
      'badges',
      'resourceName',
      'serviceName',
      'locationName',
      'locationNameSubtitle',
      'organizationAlternateName',
      'organizationAlternateNameSubtitle',
      'address',
      'transportation',
      'accessibility',
      'eligibility',
      'requiredDocuments',
      'hours',
      'contacts',
      'phoneNumbers',
      'website',
      'organizationUrl',
      'email',
      'languages',
      'interpretationServices',
      'applicationProcess',
      'fees',
      'serviceArea',
      'description',
      'categories',
      'lastAssured',
      'attribution',
      'map',
      'getDirections',
      'organization',
      'organizationName',
      'organizationNameAndAlternateName',
      'organizationNameAndDescription',
      'quality',
      'alert',
      'facets',
      'separator',
      'customAttribute'
    );

    ALTER TABLE "right_col_items"
    ALTER COLUMN "component_id"
    SET DATA TYPE "public"."enum_right_col_items_component_id" USING "component_id"::"public"."enum_right_col_items_component_id";

    ALTER TABLE "rds_search_card_layout"
    ALTER COLUMN "component_id"
    SET DATA TYPE text;

    DROP TYPE "public"."enum_rds_search_card_layout_component_id";

    CREATE TYPE "public"."enum_rds_search_card_layout_component_id" AS ENUM(
      'attribution',
      'badges',
      'resourceName',
      'serviceName',
      'eligibility',
      'applicationProcess',
      'hours',
      'locationName',
      'locationNameSubtitle',
      'organizationAlternateName',
      'organizationAlternateNameSubtitle',
      'address',
      'phone',
      'website',
      'description',
      'categories',
      'actionButtons',
      'separator',
      'customAttribute',
      'alert'
    );

    ALTER TABLE "rds_search_card_layout"
    ALTER COLUMN "component_id"
    SET DATA TYPE "public"."enum_rds_search_card_layout_component_id" USING "component_id"::"public"."enum_rds_search_card_layout_component_id";

    ALTER TABLE "_left_col_v_items"
    ALTER COLUMN "component_id"
    SET DATA TYPE text;

    DROP TYPE "public"."enum__left_col_v_items_component_id";

    CREATE TYPE "public"."enum__left_col_v_items_component_id" AS ENUM(
      'badges',
      'resourceName',
      'serviceName',
      'locationName',
      'locationNameSubtitle',
      'organizationAlternateName',
      'organizationAlternateNameSubtitle',
      'address',
      'transportation',
      'accessibility',
      'eligibility',
      'requiredDocuments',
      'hours',
      'contacts',
      'phoneNumbers',
      'website',
      'organizationUrl',
      'email',
      'languages',
      'interpretationServices',
      'applicationProcess',
      'fees',
      'serviceArea',
      'description',
      'categories',
      'lastAssured',
      'attribution',
      'map',
      'getDirections',
      'organization',
      'organizationName',
      'organizationNameAndAlternateName',
      'organizationNameAndDescription',
      'quality',
      'alert',
      'facets',
      'separator',
      'customAttribute'
    );

    ALTER TABLE "_left_col_v_items"
    ALTER COLUMN "component_id"
    SET DATA TYPE "public"."enum__left_col_v_items_component_id" USING "component_id"::"public"."enum__left_col_v_items_component_id";

    ALTER TABLE "_right_col_v_items"
    ALTER COLUMN "component_id"
    SET DATA TYPE text;

    DROP TYPE "public"."enum__right_col_v_items_component_id";

    CREATE TYPE "public"."enum__right_col_v_items_component_id" AS ENUM(
      'badges',
      'resourceName',
      'serviceName',
      'locationName',
      'locationNameSubtitle',
      'organizationAlternateName',
      'organizationAlternateNameSubtitle',
      'address',
      'transportation',
      'accessibility',
      'eligibility',
      'requiredDocuments',
      'hours',
      'contacts',
      'phoneNumbers',
      'website',
      'organizationUrl',
      'email',
      'languages',
      'interpretationServices',
      'applicationProcess',
      'fees',
      'serviceArea',
      'description',
      'categories',
      'lastAssured',
      'attribution',
      'map',
      'getDirections',
      'organization',
      'organizationName',
      'organizationNameAndAlternateName',
      'organizationNameAndDescription',
      'quality',
      'alert',
      'facets',
      'separator',
      'customAttribute'
    );

    ALTER TABLE "_right_col_v_items"
    ALTER COLUMN "component_id"
    SET DATA TYPE "public"."enum__right_col_v_items_component_id" USING "component_id"::"public"."enum__right_col_v_items_component_id";

    ALTER TABLE "_rds_v_version_search_card_layout"
    ALTER COLUMN "component_id"
    SET DATA TYPE text;

    DROP TYPE "public"."enum__rds_v_version_search_card_layout_component_id";

    CREATE TYPE "public"."enum__rds_v_version_search_card_layout_component_id" AS ENUM(
      'attribution',
      'badges',
      'resourceName',
      'serviceName',
      'eligibility',
      'applicationProcess',
      'hours',
      'locationName',
      'locationNameSubtitle',
      'organizationAlternateName',
      'organizationAlternateNameSubtitle',
      'address',
      'phone',
      'website',
      'description',
      'categories',
      'actionButtons',
      'separator',
      'customAttribute',
      'alert'
    );

    ALTER TABLE "_rds_v_version_search_card_layout"
    ALTER COLUMN "component_id"
    SET DATA TYPE "public"."enum__rds_v_version_search_card_layout_component_id" USING "component_id"::"public"."enum__rds_v_version_search_card_layout_component_id";

    ALTER TABLE "rds"
    DROP COLUMN "brand_show_home_page_tour";

    ALTER TABLE "rds"
    DROP COLUMN "header_show_feedback_button";

    ALTER TABLE "rds"
    DROP COLUMN "resource_show_feedback_button";

    ALTER TABLE "rds"
    DROP COLUMN "search_search_settings_provider_name_sort";

    ALTER TABLE "rds"
    DROP COLUMN "search_search_bar_show_taxonomy_badge";

    ALTER TABLE "rds"
    DROP COLUMN "search_search_bar_show_organization_location_badge";

    ALTER TABLE "rds"
    DROP COLUMN "search_search_bar_show_my_location_button_on_desktop";

    ALTER TABLE "rds"
    DROP COLUMN "search_show_age_filter";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_brand_show_home_page_tour";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_header_show_feedback_button";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_resource_show_feedback_button";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_search_search_settings_provider_name_sort";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_search_search_bar_show_taxonomy_badge";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_search_search_bar_show_organization_location_badge";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_search_search_bar_show_my_location_button_on_desktop";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_search_show_age_filter";
  `);
}
