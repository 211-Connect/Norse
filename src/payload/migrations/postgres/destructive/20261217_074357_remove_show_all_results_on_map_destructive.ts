import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres';

/**
 * Run after the release that carries `20261217_074357_remove_show_all_results_on_map`:
 * drops the "Show all results on the map" columns. `down` brings them back
 * off for every directory, as the setting's default was.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    DROP COLUMN IF EXISTS "search_search_settings_show_all_results_on_map";

    ALTER TABLE "_rds_v"
    DROP COLUMN IF EXISTS "version_search_search_settings_show_all_results_on_map";
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    ADD COLUMN IF NOT EXISTS "search_search_settings_show_all_results_on_map" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN IF NOT EXISTS "version_search_search_settings_show_all_results_on_map" boolean DEFAULT FALSE;
  `);
}
