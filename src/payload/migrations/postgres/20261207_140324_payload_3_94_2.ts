import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds_new_layout_callouts_options"
    DROP CONSTRAINT "rds_new_layout_callouts_options_custom_img_id_tenant_media_id_fk";

    ALTER TABLE "_rds_v_version_search_search_settings_radius_select_values"
    DROP CONSTRAINT "_rds_v_version_search_search_settings_radius_select_values_parent_id_fk";

    ALTER TABLE "_rds_v_version_new_layout_callouts_options"
    DROP CONSTRAINT "_rds_v_version_new_layout_callouts_options_custom_img_id_tenant_media_id_fk";

    DROP INDEX "_rds_v_version_search_search_settings_radius_select_values_order_idx";

    DROP INDEX "_rds_v_version_search_search_settings_radius_select_values_parent_id_idx";

    ALTER TABLE "rds_new_layout_callouts_options"
    ADD CONSTRAINT "rds_new_layout_callouts_options_custom_img_id_tenan_9da872cd_fk" FOREIGN KEY ("custom_img_id") REFERENCES "public"."tenant_media" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    ALTER TABLE "_rds_v_version_search_search_settings_radius_select_values"
    ADD CONSTRAINT "_rds_v_version_search_search_settings_radius_select_c57d4d81_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_rds_v" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "_rds_v_version_new_layout_callouts_options"
    ADD CONSTRAINT "_rds_v_version_new_layout_callouts_options_custom_i_bcf4cff0_fk" FOREIGN KEY ("custom_img_id") REFERENCES "public"."tenant_media" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    CREATE INDEX "_rds_v_version_search_search_settings_radius_selec_72c6414d_idx" ON "_rds_v_version_search_search_settings_radius_select_values" USING btree ("_order");

    CREATE INDEX "_rds_v_version_search_search_settings_radius_selec_447c0049_idx" ON "_rds_v_version_search_search_settings_radius_select_values" USING btree ("_parent_id");
  `);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds_new_layout_callouts_options"
    DROP CONSTRAINT "rds_new_layout_callouts_options_custom_img_id_tenan_9da872cd_fk";

    ALTER TABLE "_rds_v_version_search_search_settings_radius_select_values"
    DROP CONSTRAINT "_rds_v_version_search_search_settings_radius_select_c57d4d81_fk";

    ALTER TABLE "_rds_v_version_new_layout_callouts_options"
    DROP CONSTRAINT "_rds_v_version_new_layout_callouts_options_custom_i_bcf4cff0_fk";

    DROP INDEX "_rds_v_version_search_search_settings_radius_selec_72c6414d_idx";

    DROP INDEX "_rds_v_version_search_search_settings_radius_selec_447c0049_idx";

    ALTER TABLE "rds_new_layout_callouts_options"
    ADD CONSTRAINT "rds_new_layout_callouts_options_custom_img_id_tenant_media_id_fk" FOREIGN KEY ("custom_img_id") REFERENCES "public"."tenant_media" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    ALTER TABLE "_rds_v_version_search_search_settings_radius_select_values"
    ADD CONSTRAINT "_rds_v_version_search_search_settings_radius_select_values_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_rds_v" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "_rds_v_version_new_layout_callouts_options"
    ADD CONSTRAINT "_rds_v_version_new_layout_callouts_options_custom_img_id_tenant_media_id_fk" FOREIGN KEY ("custom_img_id") REFERENCES "public"."tenant_media" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    CREATE INDEX "_rds_v_version_search_search_settings_radius_select_values_order_idx" ON "_rds_v_version_search_search_settings_radius_select_values" USING btree ("_order");

    CREATE INDEX "_rds_v_version_search_search_settings_radius_select_values_parent_id_idx" ON "_rds_v_version_search_search_settings_radius_select_values" USING btree ("_parent_id");
  `);
}
