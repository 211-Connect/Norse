import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TYPE "public"."enum_rds_guides_home_placement" AS ENUM('below_topics', 'above_topics', 'hidden');

    CREATE TYPE "public"."enum_rds_guides_home_layout" AS ENUM('carousel', 'grid');

    CREATE TYPE "public"."enum_rds_guides_region_source" AS ENUM('landing_pages', 'custom');

    CREATE TYPE "public"."enum__rds_v_version_guides_home_placement" AS ENUM('below_topics', 'above_topics', 'hidden');

    CREATE TYPE "public"."enum__rds_v_version_guides_home_layout" AS ENUM('carousel', 'grid');

    CREATE TYPE "public"."enum__rds_v_version_guides_region_source" AS ENUM('landing_pages', 'custom');

    CREATE TYPE "public"."enum_guide_templates_sources_query_type" AS ENUM('taxonomy', 'text');

    CREATE TYPE "public"."enum_guide_templates_sources_kind" AS ENUM('subtopic', 'suggestion', 'custom');

    CREATE TYPE "public"."enum_guide_templates_status" AS ENUM('draft', 'published');

    CREATE TYPE "public"."enum__guide_templates_sources_v_query_type" AS ENUM('taxonomy', 'text');

    CREATE TYPE "public"."enum__guide_templates_sources_v_kind" AS ENUM('subtopic', 'suggestion', 'custom');

    CREATE TYPE "public"."enum__guide_templates_v_version_status" AS ENUM('draft', 'published');

    ALTER TYPE "public"."enum_payload_jobs_log_task_slug"
    ADD VALUE 'translateGuideTemplate' BEFORE 'sendLandingCoverageEmails';

    ALTER TYPE "public"."enum_payload_jobs_log_task_slug"
    ADD VALUE 'checkReadyMadeGuides';

    ALTER TYPE "public"."enum_payload_jobs_task_slug"
    ADD VALUE 'translateGuideTemplate' BEFORE 'sendLandingCoverageEmails';

    ALTER TYPE "public"."enum_payload_jobs_task_slug"
    ADD VALUE 'checkReadyMadeGuides';

    CREATE TABLE "guide_templates_sources" (
      "_order" integer NOT NULL,
      "_parent_id" varchar NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "label" varchar NOT NULL,
      "query_type" "enum_guide_templates_sources_query_type" DEFAULT 'taxonomy' NOT NULL,
      "query" varchar NOT NULL,
      "kind" "enum_guide_templates_sources_kind" DEFAULT 'custom' NOT NULL,
      "ref" varchar
    );

    CREATE TABLE "guide_templates_sections" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "max_resources" numeric
    );

    CREATE TABLE "guide_templates_sections_locales" (
      "heading" varchar NOT NULL,
      "description" varchar,
      "id" serial PRIMARY KEY NOT NULL,
      "_locale" "_locales" NOT NULL,
      "_parent_id" varchar NOT NULL
    );

    CREATE TABLE "guide_templates" (
      "id" serial PRIMARY KEY NOT NULL,
      "_order" varchar,
      "tenant_id" varchar,
      "status" "enum_guide_templates_status" DEFAULT 'draft' NOT NULL,
      "show_on_home" boolean DEFAULT FALSE,
      "old_slugs" jsonb,
      "image_id" integer,
      "remove_duplicates" boolean DEFAULT TRUE,
      "default_max_per_section" numeric DEFAULT 25 NOT NULL,
      "ready_made_areas" jsonb,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE TABLE "guide_templates_locales" (
      "name" varchar NOT NULL,
      "slug" varchar,
      "description" varchar,
      "id" serial PRIMARY KEY NOT NULL,
      "_locale" "_locales" NOT NULL,
      "_parent_id" integer NOT NULL
    );

    CREATE TABLE "_guide_templates_sources_v" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" serial PRIMARY KEY NOT NULL,
      "label" varchar NOT NULL,
      "query_type" "enum__guide_templates_sources_v_query_type" DEFAULT 'taxonomy' NOT NULL,
      "query" varchar NOT NULL,
      "kind" "enum__guide_templates_sources_v_kind" DEFAULT 'custom' NOT NULL,
      "ref" varchar,
      "_uuid" varchar
    );

    CREATE TABLE "_guide_templates_v_version_sections" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" serial PRIMARY KEY NOT NULL,
      "max_resources" numeric,
      "_uuid" varchar
    );

    CREATE TABLE "_guide_templates_v_version_sections_locales" (
      "heading" varchar NOT NULL,
      "description" varchar,
      "id" serial PRIMARY KEY NOT NULL,
      "_locale" "_locales" NOT NULL,
      "_parent_id" integer NOT NULL
    );

    CREATE TABLE "_guide_templates_v" (
      "id" serial PRIMARY KEY NOT NULL,
      "parent_id" integer,
      "version__order" varchar,
      "version_tenant_id" varchar,
      "version_status" "enum__guide_templates_v_version_status" DEFAULT 'draft' NOT NULL,
      "version_show_on_home" boolean DEFAULT FALSE,
      "version_old_slugs" jsonb,
      "version_image_id" integer,
      "version_remove_duplicates" boolean DEFAULT TRUE,
      "version_default_max_per_section" numeric DEFAULT 25 NOT NULL,
      "version_ready_made_areas" jsonb,
      "version_updated_at" timestamp(3) with time zone,
      "version_created_at" timestamp(3) with time zone,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );

    CREATE TABLE "_guide_templates_v_locales" (
      "version_name" varchar NOT NULL,
      "version_slug" varchar,
      "version_description" varchar,
      "id" serial PRIMARY KEY NOT NULL,
      "_locale" "_locales" NOT NULL,
      "_parent_id" integer NOT NULL
    );

    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_enable_guides" boolean DEFAULT FALSE;

    ALTER TABLE "rds"
    ADD COLUMN "guides_home_placement" "enum_rds_guides_home_placement" DEFAULT 'below_topics';

    ALTER TABLE "rds"
    ADD COLUMN "guides_home_layout" "enum_rds_guides_home_layout" DEFAULT 'carousel';

    ALTER TABLE "rds"
    ADD COLUMN "guides_home_limit" numeric DEFAULT 4;

    ALTER TABLE "rds"
    ADD COLUMN "guides_show_in_header_menu" boolean DEFAULT TRUE;

    ALTER TABLE "rds"
    ADD COLUMN "guides_show_organization_link" boolean DEFAULT FALSE;

    ALTER TABLE "rds"
    ADD COLUMN "guides_region_source" "enum_rds_guides_region_source" DEFAULT 'landing_pages';

    ALTER TABLE "rds"
    ADD COLUMN "guides_regions" jsonb;

    ALTER TABLE "rds_locales"
    ADD COLUMN "guides_texts_heading" varchar;

    ALTER TABLE "rds_locales"
    ADD COLUMN "guides_texts_intro" varchar;

    ALTER TABLE "rds_locales"
    ADD COLUMN "guides_texts_organization_link" varchar;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_enable_guides" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_guides_home_placement" "enum__rds_v_version_guides_home_placement" DEFAULT 'below_topics';

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_guides_home_layout" "enum__rds_v_version_guides_home_layout" DEFAULT 'carousel';

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_guides_home_limit" numeric DEFAULT 4;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_guides_show_in_header_menu" boolean DEFAULT TRUE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_guides_show_organization_link" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_guides_region_source" "enum__rds_v_version_guides_region_source" DEFAULT 'landing_pages';

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_guides_regions" jsonb;

    ALTER TABLE "_rds_v_locales"
    ADD COLUMN "version_guides_texts_heading" varchar;

    ALTER TABLE "_rds_v_locales"
    ADD COLUMN "version_guides_texts_intro" varchar;

    ALTER TABLE "_rds_v_locales"
    ADD COLUMN "version_guides_texts_organization_link" varchar;

    ALTER TABLE "payload_locked_documents_rels"
    ADD COLUMN "guide_templates_id" integer;

    ALTER TABLE "guide_templates_sources"
    ADD CONSTRAINT "guide_templates_sources_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."guide_templates_sections" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "guide_templates_sections"
    ADD CONSTRAINT "guide_templates_sections_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."guide_templates" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "guide_templates_sections_locales"
    ADD CONSTRAINT "guide_templates_sections_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."guide_templates_sections" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "guide_templates"
    ADD CONSTRAINT "guide_templates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    ALTER TABLE "guide_templates"
    ADD CONSTRAINT "guide_templates_image_id_tenant_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."tenant_media" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    ALTER TABLE "guide_templates_locales"
    ADD CONSTRAINT "guide_templates_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."guide_templates" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "_guide_templates_sources_v"
    ADD CONSTRAINT "_guide_templates_sources_v_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_guide_templates_v_version_sections" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "_guide_templates_v_version_sections"
    ADD CONSTRAINT "_guide_templates_v_version_sections_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_guide_templates_v" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "_guide_templates_v_version_sections_locales"
    ADD CONSTRAINT "_guide_templates_v_version_sections_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_guide_templates_v_version_sections" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    ALTER TABLE "_guide_templates_v"
    ADD CONSTRAINT "_guide_templates_v_parent_id_guide_templates_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."guide_templates" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    ALTER TABLE "_guide_templates_v"
    ADD CONSTRAINT "_guide_templates_v_version_tenant_id_tenants_id_fk" FOREIGN KEY ("version_tenant_id") REFERENCES "public"."tenants" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    ALTER TABLE "_guide_templates_v"
    ADD CONSTRAINT "_guide_templates_v_version_image_id_tenant_media_id_fk" FOREIGN KEY ("version_image_id") REFERENCES "public"."tenant_media" ("id") ON DELETE SET NULL ON UPDATE NO ACTION;

    ALTER TABLE "_guide_templates_v_locales"
    ADD CONSTRAINT "_guide_templates_v_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_guide_templates_v" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    CREATE INDEX "guide_templates_sources_order_idx" ON "guide_templates_sources" USING btree ("_order");

    CREATE INDEX "guide_templates_sources_parent_id_idx" ON "guide_templates_sources" USING btree ("_parent_id");

    CREATE INDEX "guide_templates_sections_order_idx" ON "guide_templates_sections" USING btree ("_order");

    CREATE INDEX "guide_templates_sections_parent_id_idx" ON "guide_templates_sections" USING btree ("_parent_id");

    CREATE UNIQUE INDEX "guide_templates_sections_locales_locale_parent_id_unique" ON "guide_templates_sections_locales" USING btree ("_locale", "_parent_id");

    CREATE INDEX "guide_templates_sections_locales_parent_id_idx" ON "guide_templates_sections_locales" USING btree ("_parent_id");

    CREATE INDEX "guide_templates__order_idx" ON "guide_templates" USING btree ("_order");

    CREATE INDEX "guide_templates_tenant_idx" ON "guide_templates" USING btree ("tenant_id");

    CREATE INDEX "guide_templates_status_idx" ON "guide_templates" USING btree ("status");

    CREATE INDEX "guide_templates_image_idx" ON "guide_templates" USING btree ("image_id");

    CREATE INDEX "guide_templates_updated_at_idx" ON "guide_templates" USING btree ("updated_at");

    CREATE INDEX "guide_templates_created_at_idx" ON "guide_templates" USING btree ("created_at");

    CREATE INDEX "guide_templates_slug_idx" ON "guide_templates_locales" USING btree ("slug", "_locale");

    CREATE UNIQUE INDEX "guide_templates_locales_locale_parent_id_unique" ON "guide_templates_locales" USING btree ("_locale", "_parent_id");

    CREATE INDEX "guide_templates_locales_parent_id_idx" ON "guide_templates_locales" USING btree ("_parent_id");

    CREATE INDEX "_guide_templates_sources_v_order_idx" ON "_guide_templates_sources_v" USING btree ("_order");

    CREATE INDEX "_guide_templates_sources_v_parent_id_idx" ON "_guide_templates_sources_v" USING btree ("_parent_id");

    CREATE INDEX "_guide_templates_v_version_sections_order_idx" ON "_guide_templates_v_version_sections" USING btree ("_order");

    CREATE INDEX "_guide_templates_v_version_sections_parent_id_idx" ON "_guide_templates_v_version_sections" USING btree ("_parent_id");

    CREATE UNIQUE INDEX "_guide_templates_v_version_sections_locales_locale_parent_id" ON "_guide_templates_v_version_sections_locales" USING btree ("_locale", "_parent_id");

    CREATE INDEX "_guide_templates_v_version_sections_locales_parent_id_idx" ON "_guide_templates_v_version_sections_locales" USING btree ("_parent_id");

    CREATE INDEX "_guide_templates_v_parent_idx" ON "_guide_templates_v" USING btree ("parent_id");

    CREATE INDEX "_guide_templates_v_version_version__order_idx" ON "_guide_templates_v" USING btree ("version__order");

    CREATE INDEX "_guide_templates_v_version_version_tenant_idx" ON "_guide_templates_v" USING btree ("version_tenant_id");

    CREATE INDEX "_guide_templates_v_version_version_status_idx" ON "_guide_templates_v" USING btree ("version_status");

    CREATE INDEX "_guide_templates_v_version_version_image_idx" ON "_guide_templates_v" USING btree ("version_image_id");

    CREATE INDEX "_guide_templates_v_version_version_updated_at_idx" ON "_guide_templates_v" USING btree ("version_updated_at");

    CREATE INDEX "_guide_templates_v_version_version_created_at_idx" ON "_guide_templates_v" USING btree ("version_created_at");

    CREATE INDEX "_guide_templates_v_created_at_idx" ON "_guide_templates_v" USING btree ("created_at");

    CREATE INDEX "_guide_templates_v_updated_at_idx" ON "_guide_templates_v" USING btree ("updated_at");

    CREATE INDEX "_guide_templates_v_version_version_slug_idx" ON "_guide_templates_v_locales" USING btree ("version_slug", "_locale");

    CREATE UNIQUE INDEX "_guide_templates_v_locales_locale_parent_id_unique" ON "_guide_templates_v_locales" USING btree ("_locale", "_parent_id");

    CREATE INDEX "_guide_templates_v_locales_parent_id_idx" ON "_guide_templates_v_locales" USING btree ("_parent_id");

    ALTER TABLE "payload_locked_documents_rels"
    ADD CONSTRAINT "payload_locked_documents_rels_guide_templates_fk" FOREIGN KEY ("guide_templates_id") REFERENCES "public"."guide_templates" ("id") ON DELETE CASCADE ON UPDATE NO ACTION;

    CREATE INDEX "payload_locked_documents_rels_guide_templates_id_idx" ON "payload_locked_documents_rels" USING btree ("guide_templates_id");
  `);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "guide_templates_sources" DISABLE ROW LEVEL SECURITY;

    ALTER TABLE "guide_templates_sections" DISABLE ROW LEVEL SECURITY;

    ALTER TABLE "guide_templates_sections_locales" DISABLE ROW LEVEL SECURITY;

    ALTER TABLE "guide_templates" DISABLE ROW LEVEL SECURITY;

    ALTER TABLE "guide_templates_locales" DISABLE ROW LEVEL SECURITY;

    ALTER TABLE "_guide_templates_sources_v" DISABLE ROW LEVEL SECURITY;

    ALTER TABLE "_guide_templates_v_version_sections" DISABLE ROW LEVEL SECURITY;

    ALTER TABLE "_guide_templates_v_version_sections_locales" DISABLE ROW LEVEL SECURITY;

    ALTER TABLE "_guide_templates_v" DISABLE ROW LEVEL SECURITY;

    ALTER TABLE "_guide_templates_v_locales" DISABLE ROW LEVEL SECURITY;

    DROP TABLE "guide_templates_sources" CASCADE;

    DROP TABLE "guide_templates_sections" CASCADE;

    DROP TABLE "guide_templates_sections_locales" CASCADE;

    DROP TABLE "guide_templates" CASCADE;

    DROP TABLE "guide_templates_locales" CASCADE;

    DROP TABLE "_guide_templates_sources_v" CASCADE;

    DROP TABLE "_guide_templates_v_version_sections" CASCADE;

    DROP TABLE "_guide_templates_v_version_sections_locales" CASCADE;

    DROP TABLE "_guide_templates_v" CASCADE;

    DROP TABLE "_guide_templates_v_locales" CASCADE;

    ALTER TABLE "payload_locked_documents_rels"
    DROP CONSTRAINT "payload_locked_documents_rels_guide_templates_fk";

    ALTER TABLE "payload_jobs_log"
    ALTER COLUMN "task_slug"
    SET DATA TYPE text;

    DROP TYPE "public"."enum_payload_jobs_log_task_slug";

    CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM(
      'inline',
      'translateTopics',
      'translate',
      'warmCache',
      'deliverScheduledPdfs',
      'generateLandingPages',
      'warmLandingPages',
      'translateLandingTopic',
      'sendLandingCoverageEmails',
      'refreshResourceSitemap'
    );

    ALTER TABLE "payload_jobs_log"
    ALTER COLUMN "task_slug"
    SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";

    ALTER TABLE "payload_jobs"
    ALTER COLUMN "task_slug"
    SET DATA TYPE text;

    DROP TYPE "public"."enum_payload_jobs_task_slug";

    CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM(
      'inline',
      'translateTopics',
      'translate',
      'warmCache',
      'deliverScheduledPdfs',
      'generateLandingPages',
      'warmLandingPages',
      'translateLandingTopic',
      'sendLandingCoverageEmails',
      'refreshResourceSitemap'
    );

    ALTER TABLE "payload_jobs"
    ALTER COLUMN "task_slug"
    SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";

    DROP INDEX "payload_locked_documents_rels_guide_templates_id_idx";

    ALTER TABLE "rds"
    DROP COLUMN "feature_flags_enable_guides";

    ALTER TABLE "rds"
    DROP COLUMN "guides_home_placement";

    ALTER TABLE "rds"
    DROP COLUMN "guides_home_layout";

    ALTER TABLE "rds"
    DROP COLUMN "guides_home_limit";

    ALTER TABLE "rds"
    DROP COLUMN "guides_show_in_header_menu";

    ALTER TABLE "rds"
    DROP COLUMN "guides_show_organization_link";

    ALTER TABLE "rds"
    DROP COLUMN "guides_region_source";

    ALTER TABLE "rds"
    DROP COLUMN "guides_regions";

    ALTER TABLE "rds_locales"
    DROP COLUMN "guides_texts_heading";

    ALTER TABLE "rds_locales"
    DROP COLUMN "guides_texts_intro";

    ALTER TABLE "rds_locales"
    DROP COLUMN "guides_texts_organization_link";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_feature_flags_enable_guides";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_guides_home_placement";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_guides_home_layout";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_guides_home_limit";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_guides_show_in_header_menu";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_guides_show_organization_link";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_guides_region_source";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_guides_regions";

    ALTER TABLE "_rds_v_locales"
    DROP COLUMN "version_guides_texts_heading";

    ALTER TABLE "_rds_v_locales"
    DROP COLUMN "version_guides_texts_intro";

    ALTER TABLE "_rds_v_locales"
    DROP COLUMN "version_guides_texts_organization_link";

    ALTER TABLE "payload_locked_documents_rels"
    DROP COLUMN "guide_templates_id";

    DROP TYPE "public"."enum_rds_guides_home_placement";

    DROP TYPE "public"."enum_rds_guides_home_layout";

    DROP TYPE "public"."enum_rds_guides_region_source";

    DROP TYPE "public"."enum__rds_v_version_guides_home_placement";

    DROP TYPE "public"."enum__rds_v_version_guides_home_layout";

    DROP TYPE "public"."enum__rds_v_version_guides_region_source";

    DROP TYPE "public"."enum_guide_templates_sources_query_type";

    DROP TYPE "public"."enum_guide_templates_sources_kind";

    DROP TYPE "public"."enum_guide_templates_status";

    DROP TYPE "public"."enum__guide_templates_sources_v_query_type";

    DROP TYPE "public"."enum__guide_templates_sources_v_kind";

    DROP TYPE "public"."enum__guide_templates_v_version_status";
  `);
}
