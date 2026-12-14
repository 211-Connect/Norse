import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "lp_topics"
    ADD COLUMN "translated_at" timestamp(3) with time zone;

    ALTER TABLE "_lp_topics_v"
    ADD COLUMN "version_translated_at" timestamp(3) with time zone;

    CREATE INDEX "tenant_translatedAt_idx" ON "lp_topics" USING btree ("tenant_id", "translated_at");

    CREATE INDEX "version_tenant_version_translatedAt_idx" ON "_lp_topics_v" USING btree ("version_tenant_id", "version_translated_at");
  `);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP INDEX "tenant_translatedAt_idx";

    DROP INDEX "version_tenant_version_translatedAt_idx";

    ALTER TABLE "lp_topics"
    DROP COLUMN "translated_at";

    ALTER TABLE "_lp_topics_v"
    DROP COLUMN "version_translated_at";
  `);
}
