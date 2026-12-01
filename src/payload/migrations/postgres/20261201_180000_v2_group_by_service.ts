import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    ADD COLUMN IF NOT EXISTS "search_search_settings_group_v2_by_service" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN IF NOT EXISTS "version_search_search_settings_group_v2_by_service" boolean DEFAULT FALSE;
  `);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    DROP COLUMN IF EXISTS "search_search_settings_group_v2_by_service";

    ALTER TABLE "_rds_v"
    DROP COLUMN IF EXISTS "version_search_search_settings_group_v2_by_service";
  `);
}
