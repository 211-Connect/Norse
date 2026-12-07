import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres';

/**
 * Payload 3.94.1 backports Drizzle's hashed short names for index and foreign
 * key names longer than Postgres's 63-character limit. Five objects on
 * resource-directory tables get new names.
 *
 * Additive only: the objects are created under their new names next to the
 * old ones, which stay for the running release (duplicate foreign keys and
 * indexes are harmless). The old ones are dropped after release by
 * `destructive/20261207_140324_payload_3_94_2_destructive.ts`.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds_new_layout_callouts_options"
    ADD CONSTRAINT "rds_new_layout_callouts_options_custom_img_id_tenan_9da872cd_fk" FOREIGN KEY ("custom_img_id") REFERENCES "public"."tenant_media" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    ALTER TABLE "_rds_v_version_search_search_settings_radius_select_values"
    ADD CONSTRAINT "_rds_v_version_search_search_settings_radius_select_c57d4d81_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_rds_v" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "_rds_v_version_new_layout_callouts_options"
    ADD CONSTRAINT "_rds_v_version_new_layout_callouts_options_custom_i_bcf4cff0_fk" FOREIGN KEY ("custom_img_id") REFERENCES "public"."tenant_media" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    CREATE INDEX IF NOT EXISTS "_rds_v_version_search_search_settings_radius_selec_72c6414d_idx" ON "_rds_v_version_search_search_settings_radius_select_values" USING btree ("_order");

    CREATE INDEX IF NOT EXISTS "_rds_v_version_search_search_settings_radius_selec_447c0049_idx" ON "_rds_v_version_search_search_settings_radius_select_values" USING btree ("_parent_id");
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds_new_layout_callouts_options"
    DROP CONSTRAINT IF EXISTS "rds_new_layout_callouts_options_custom_img_id_tenan_9da872cd_fk";

    ALTER TABLE "_rds_v_version_search_search_settings_radius_select_values"
    DROP CONSTRAINT IF EXISTS "_rds_v_version_search_search_settings_radius_select_c57d4d81_fk";

    ALTER TABLE "_rds_v_version_new_layout_callouts_options"
    DROP CONSTRAINT IF EXISTS "_rds_v_version_new_layout_callouts_options_custom_i_bcf4cff0_fk";

    DROP INDEX IF EXISTS "_rds_v_version_search_search_settings_radius_selec_72c6414d_idx";

    DROP INDEX IF EXISTS "_rds_v_version_search_search_settings_radius_selec_447c0049_idx";
  `);
}
