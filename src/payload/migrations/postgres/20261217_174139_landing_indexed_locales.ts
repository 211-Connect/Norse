import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TYPE "public"."enum_rds_landing_pages_indexed_locales" AS ENUM(
      'am',
      'ar',
      'de',
      'en',
      'es',
      'fa',
      'fj',
      'fi',
      'fil',
      'ff',
      'fr',
      'gu',
      'hi',
      'hr',
      'ht',
      'haw',
      'ja',
      'ko',
      'km',
      'lo',
      'mww',
      'ne',
      'om',
      'or',
      'pl',
      'ps',
      'prs',
      'pt',
      'rw',
      'ru',
      'sm',
      'so',
      'sw',
      'tl',
      'uk',
      'vi',
      'yue',
      'zh-Hans',
      'zh-Hant'
    );

    CREATE TYPE "public"."enum__rds_v_version_landing_pages_indexed_locales" AS ENUM(
      'am',
      'ar',
      'de',
      'en',
      'es',
      'fa',
      'fj',
      'fi',
      'fil',
      'ff',
      'fr',
      'gu',
      'hi',
      'hr',
      'ht',
      'haw',
      'ja',
      'ko',
      'km',
      'lo',
      'mww',
      'ne',
      'om',
      'or',
      'pl',
      'ps',
      'prs',
      'pt',
      'rw',
      'ru',
      'sm',
      'so',
      'sw',
      'tl',
      'uk',
      'vi',
      'yue',
      'zh-Hans',
      'zh-Hant'
    );

    CREATE TABLE "rds_landing_pages_indexed_locales" (
      "order" integer NOT NULL,
      "parent_id" varchar NOT NULL,
      "value" "enum_rds_landing_pages_indexed_locales",
      "id" serial PRIMARY KEY NOT NULL
    );

    CREATE TABLE "_rds_v_version_landing_pages_indexed_locales" (
      "order" integer NOT NULL,
      "parent_id" integer NOT NULL,
      "value" "enum__rds_v_version_landing_pages_indexed_locales",
      "id" serial PRIMARY KEY NOT NULL
    );

    ALTER TABLE "rds_landing_pages_indexed_locales"
    ADD CONSTRAINT "rds_landing_pages_indexed_locales_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."rds" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "_rds_v_version_landing_pages_indexed_locales"
    ADD CONSTRAINT "_rds_v_version_landing_pages_indexed_locales_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_rds_v" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    CREATE INDEX "rds_landing_pages_indexed_locales_order_idx" ON "rds_landing_pages_indexed_locales" USING btree ("order");

    CREATE INDEX "rds_landing_pages_indexed_locales_parent_idx" ON "rds_landing_pages_indexed_locales" USING btree ("parent_id");

    CREATE INDEX "_rds_v_version_landing_pages_indexed_locales_order_idx" ON "_rds_v_version_landing_pages_indexed_locales" USING btree ("order");

    CREATE INDEX "_rds_v_version_landing_pages_indexed_locales_parent_idx" ON "_rds_v_version_landing_pages_indexed_locales" USING btree ("parent_id");
  `);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE "rds_landing_pages_indexed_locales" CASCADE;

    DROP TABLE "_rds_v_version_landing_pages_indexed_locales" CASCADE;

    DROP TYPE "public"."enum_rds_landing_pages_indexed_locales";

    DROP TYPE "public"."enum__rds_v_version_landing_pages_indexed_locales";
  `);
}
