import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres';

/**
 * Run after the release that carries `20261210_070132_payload_3_94_2`: drops
 * the foreign keys and indexes that Payload 3.94.1 renamed. Their old names
 * are longer than 63 characters; Postgres truncates them here the same way it
 * did when it created them, so the names match.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds_new_layout_callouts_options"
    DROP CONSTRAINT IF EXISTS "rds_new_layout_callouts_options_custom_img_id_tenant_media_id_fk";

    ALTER TABLE "_rds_v_version_search_search_settings_radius_select_values"
    DROP CONSTRAINT IF EXISTS "_rds_v_version_search_search_settings_radius_select_values_parent_id_fk";

    ALTER TABLE "_rds_v_version_new_layout_callouts_options"
    DROP CONSTRAINT IF EXISTS "_rds_v_version_new_layout_callouts_options_custom_img_id_tenant_media_id_fk";

    DROP INDEX IF EXISTS "_rds_v_version_search_search_settings_radius_select_values_order_idx";

    DROP INDEX IF EXISTS "_rds_v_version_search_search_settings_radius_select_values_parent_id_idx";
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds_new_layout_callouts_options"
    ADD CONSTRAINT "rds_new_layout_callouts_options_custom_img_id_tenant_media_id_fk" FOREIGN KEY ("custom_img_id") REFERENCES "public"."tenant_media" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    ALTER TABLE "_rds_v_version_search_search_settings_radius_select_values"
    ADD CONSTRAINT "_rds_v_version_search_search_settings_radius_select_values_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_rds_v" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "_rds_v_version_new_layout_callouts_options"
    ADD CONSTRAINT "_rds_v_version_new_layout_callouts_options_custom_img_id_tenant_media_id_fk" FOREIGN KEY ("custom_img_id") REFERENCES "public"."tenant_media" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    CREATE INDEX IF NOT EXISTS "_rds_v_version_search_search_settings_radius_select_values_order_idx" ON "_rds_v_version_search_search_settings_radius_select_values" USING btree ("_order");

    CREATE INDEX IF NOT EXISTS "_rds_v_version_search_search_settings_radius_select_values_parent_id_idx" ON "_rds_v_version_search_search_settings_radius_select_values" USING btree ("_parent_id");
  `);
}
