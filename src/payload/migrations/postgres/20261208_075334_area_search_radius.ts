import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TYPE "public"."radius_match" AS ENUM('located', 'serving');

    ALTER TABLE "rds"
    ADD COLUMN "search_search_settings_radius_match" "radius_match" DEFAULT 'located';

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_search_search_settings_radius_match" "radius_match" DEFAULT 'located';
  `);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    DROP COLUMN "search_search_settings_radius_match";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_search_search_settings_radius_match";

    DROP TYPE "public"."radius_match";
  `);
}
