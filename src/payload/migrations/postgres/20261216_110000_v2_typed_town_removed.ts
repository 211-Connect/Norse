import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres';

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    DROP COLUMN IF EXISTS "search_search_settings_typed_town_v2";

    ALTER TABLE "_rds_v"
    DROP COLUMN IF EXISTS "version_search_search_settings_typed_town_v2";
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    ADD COLUMN IF NOT EXISTS "search_search_settings_typed_town_v2" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN IF NOT EXISTS "version_search_search_settings_typed_town_v2" boolean DEFAULT FALSE;
  `);
}
