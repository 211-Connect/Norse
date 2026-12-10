import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres';

/**
 * After release of `20261209_104507_flags_to_settings`: turns the last
 * `turnResourceCardTaxonomiesIntoLinks = false` directories' Taxonomies rows
 * into "Taxonomies (no links)", then drops the old feature flag columns.
 * Not registered in `index.ts` (see README).
 *
 * Flag edits made in the old release after the additive migration ran are
 * not carried over.
 */

const NO_LINKS = `NOT COALESCE(r.feature_flags_turn_resource_card_taxonomies_into_links, true)`;

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(
    sql.raw(`
    UPDATE left_col_items i SET component_id = 'categoriesPlain'
    FROM left_col c, rds r
    WHERE i._parent_id = c.id AND c._parent_id = r.id
      AND i.component_id = 'categories' AND ${NO_LINKS};
    UPDATE right_col_items i SET component_id = 'categoriesPlain'
    FROM right_col c, rds r
    WHERE i._parent_id = c.id AND c._parent_id = r.id
      AND i.component_id = 'categories' AND ${NO_LINKS};
    UPDATE rds_search_card_layout l SET component_id = 'categoriesPlain'
    FROM rds r
    WHERE l._parent_id = r.id AND l.component_id = 'categories' AND ${NO_LINKS};
    ALTER TABLE "rds" DROP COLUMN "feature_flags_show_home_page_tour";
    ALTER TABLE "rds" DROP COLUMN "feature_flags_show_feedback_button_global";
    ALTER TABLE "rds" DROP COLUMN "feature_flags_show_feedback_button_on_resource_pages";
    ALTER TABLE "rds" DROP COLUMN "feature_flags_show_search_and_resource_service_name";
    ALTER TABLE "rds" DROP COLUMN "feature_flags_show_suggestion_list_taxonomy_badge";
    ALTER TABLE "rds" DROP COLUMN "feature_flags_show_organization_location_badge";
    ALTER TABLE "rds" DROP COLUMN "feature_flags_show_use_my_location_button_on_desktop";
    ALTER TABLE "rds" DROP COLUMN "feature_flags_show_age_filter";
    ALTER TABLE "rds" DROP COLUMN "feature_flags_show_print_button";
    ALTER TABLE "rds" DROP COLUMN "feature_flags_turn_resource_card_taxonomies_into_links";
    ALTER TABLE "_rds_v" DROP COLUMN "version_feature_flags_show_home_page_tour";
    ALTER TABLE "_rds_v" DROP COLUMN "version_feature_flags_show_feedback_button_global";
    ALTER TABLE "_rds_v" DROP COLUMN "version_feature_flags_show_feedback_button_on_resource_pages";
    ALTER TABLE "_rds_v" DROP COLUMN "version_feature_flags_show_search_and_resource_service_name";
    ALTER TABLE "_rds_v" DROP COLUMN "version_feature_flags_show_suggestion_list_taxonomy_badge";
    ALTER TABLE "_rds_v" DROP COLUMN "version_feature_flags_show_organization_location_badge";
    ALTER TABLE "_rds_v" DROP COLUMN "version_feature_flags_show_use_my_location_button_on_desktop";
    ALTER TABLE "_rds_v" DROP COLUMN "version_feature_flags_show_age_filter";
    ALTER TABLE "_rds_v" DROP COLUMN "version_feature_flags_show_print_button";
    ALTER TABLE "_rds_v" DROP COLUMN "version_feature_flags_turn_resource_card_taxonomies_into_links";
  `),
  );
}

/** Re-creates the old columns from the new settings and layouts. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_show_home_page_tour" boolean;

    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_show_feedback_button_global" boolean;

    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_show_feedback_button_on_resource_pages" boolean;

    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_show_search_and_resource_service_name" boolean;

    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_show_suggestion_list_taxonomy_badge" boolean;

    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_show_organization_location_badge" boolean;

    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_show_use_my_location_button_on_desktop" boolean;

    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_show_age_filter" boolean;

    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_show_print_button" boolean;

    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_turn_resource_card_taxonomies_into_links" boolean;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_show_home_page_tour" boolean;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_show_feedback_button_global" boolean;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_show_feedback_button_on_resource_pages" boolean;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_show_search_and_resource_service_name" boolean;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_show_suggestion_list_taxonomy_badge" boolean;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_show_organization_location_badge" boolean;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_show_use_my_location_button_on_desktop" boolean;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_show_age_filter" boolean;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_show_print_button" boolean;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_turn_resource_card_taxonomies_into_links" boolean;

    UPDATE rds
    SET
      "feature_flags_show_home_page_tour" = "brand_show_home_page_tour",
      "feature_flags_show_feedback_button_global" = "header_show_feedback_button",
      "feature_flags_show_feedback_button_on_resource_pages" = "resource_show_feedback_button",
      "feature_flags_show_search_and_resource_service_name" = "search_search_settings_provider_name_sort",
      "feature_flags_show_suggestion_list_taxonomy_badge" = "search_search_bar_show_taxonomy_badge",
      "feature_flags_show_organization_location_badge" = "search_search_bar_show_organization_location_badge",
      "feature_flags_show_use_my_location_button_on_desktop" = "search_search_bar_show_my_location_button_on_desktop",
      "feature_flags_show_age_filter" = "search_show_age_filter";

    UPDATE _rds_v
    SET
      "version_feature_flags_show_home_page_tour" = "version_brand_show_home_page_tour",
      "version_feature_flags_show_feedback_button_global" = "version_header_show_feedback_button",
      "version_feature_flags_show_feedback_button_on_resource_pages" = "version_resource_show_feedback_button",
      "version_feature_flags_show_search_and_resource_service_name" = "version_search_search_settings_provider_name_sort",
      "version_feature_flags_show_suggestion_list_taxonomy_badge" = "version_search_search_bar_show_taxonomy_badge",
      "version_feature_flags_show_organization_location_badge" = "version_search_search_bar_show_organization_location_badge",
      "version_feature_flags_show_use_my_location_button_on_desktop" = "version_search_search_bar_show_my_location_button_on_desktop",
      "version_feature_flags_show_age_filter" = "version_search_show_age_filter";

    UPDATE rds r
    SET
      feature_flags_show_print_button = FALSE,
      feature_flags_turn_resource_card_taxonomies_into_links = NOT (
        EXISTS (
          SELECT
            1
          FROM
            left_col_items i
            JOIN left_col c ON c.id = i._parent_id
          WHERE
            c._parent_id = r.id
            AND i.component_id = 'categoriesPlain'
        )
        OR EXISTS (
          SELECT
            1
          FROM
            right_col_items i
            JOIN right_col c ON c.id = i._parent_id
          WHERE
            c._parent_id = r.id
            AND i.component_id = 'categoriesPlain'
        )
        OR EXISTS (
          SELECT
            1
          FROM
            rds_search_card_layout l
          WHERE
            l._parent_id = r.id
            AND l.component_id = 'categoriesPlain'
        )
      );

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
  `);
}
