import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."cutoff_window" AS ENUM('on', 'off', 'evidence');
  ALTER TABLE "rds" ADD COLUMN "search_search_settings_cutoff_window" "cutoff_window";
  ALTER TABLE "_rds_v" ADD COLUMN "version_search_search_settings_cutoff_window" "cutoff_window";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "rds" DROP COLUMN "search_search_settings_cutoff_window";
  ALTER TABLE "_rds_v" DROP COLUMN "version_search_search_settings_cutoff_window";
  DROP TYPE "public"."cutoff_window";`)
}
