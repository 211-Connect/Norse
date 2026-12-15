import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE "tenants_dev_site_access_visitors" (
      "_order" integer NOT NULL,
      "_parent_id" varchar NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "email" varchar NOT NULL,
      "note" varchar
    );

    ALTER TABLE "tenants_dev_site_access_visitors"
    ADD CONSTRAINT "tenants_dev_site_access_visitors_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."tenants" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    CREATE INDEX "tenants_dev_site_access_visitors_order_idx" ON "tenants_dev_site_access_visitors" USING btree ("_order");

    CREATE INDEX "tenants_dev_site_access_visitors_parent_id_idx" ON "tenants_dev_site_access_visitors" USING btree ("_parent_id");
  `);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE "tenants_dev_site_access_visitors" CASCADE;
  `);
}
