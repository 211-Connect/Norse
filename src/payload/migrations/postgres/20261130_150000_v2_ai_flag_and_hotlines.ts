import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    ADD COLUMN IF NOT EXISTS "feature_flags_enable_v2_ai" boolean DEFAULT TRUE;

    ALTER TABLE "_rds_v"
    ADD COLUMN IF NOT EXISTS "version_feature_flags_enable_v2_ai" boolean DEFAULT TRUE;

    CREATE TABLE IF NOT EXISTS "rds_search_search_settings_hotlines" (
      "_order" integer NOT NULL,
      "_parent_id" varchar NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "label" varchar NOT NULL,
      "number" varchar NOT NULL
    );

    CREATE TABLE IF NOT EXISTS "_rds_v_version_search_search_settings_hotlines" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" serial PRIMARY KEY NOT NULL,
      "label" varchar NOT NULL,
      "number" varchar NOT NULL,
      "_uuid" varchar
    );

    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'rds_search_search_settings_hotlines_parent_id_fk'
      ) THEN
        ALTER TABLE "rds_search_search_settings_hotlines"
        ADD CONSTRAINT "rds_search_search_settings_hotlines_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."rds" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;
      END IF;
    END $$;

    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = '_rds_v_version_search_search_settings_hotlines_parent_id_fk'
      ) THEN
        ALTER TABLE "_rds_v_version_search_search_settings_hotlines"
        ADD CONSTRAINT "_rds_v_version_search_search_settings_hotlines_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_rds_v" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;
      END IF;
    END $$;

    CREATE INDEX IF NOT EXISTS "rds_search_search_settings_hotlines_order_idx" ON "rds_search_search_settings_hotlines" USING btree ("_order");

    CREATE INDEX IF NOT EXISTS "rds_search_search_settings_hotlines_parent_id_idx" ON "rds_search_search_settings_hotlines" USING btree ("_parent_id");

    CREATE INDEX IF NOT EXISTS "_rds_v_version_search_search_settings_hotlines_order_idx" ON "_rds_v_version_search_search_settings_hotlines" USING btree ("_order");

    CREATE INDEX IF NOT EXISTS "_rds_v_version_search_search_settings_hotlines_parent_id_idx" ON "_rds_v_version_search_search_settings_hotlines" USING btree ("_parent_id");
  `);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    DROP COLUMN IF EXISTS "feature_flags_enable_v2_ai";

    ALTER TABLE "_rds_v"
    DROP COLUMN IF EXISTS "version_feature_flags_enable_v2_ai";

    DROP TABLE IF EXISTS "rds_search_search_settings_hotlines" CASCADE;

    DROP TABLE IF EXISTS "_rds_v_version_search_search_settings_hotlines" CASCADE;
  `);
}
