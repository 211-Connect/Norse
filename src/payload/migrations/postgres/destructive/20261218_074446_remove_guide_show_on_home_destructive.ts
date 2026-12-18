import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres';

/**
 * Run after the release that carries `20261218_074446_remove_guide_show_on_home`:
 * drops the guide templates' "Show on home page" columns. `down` brings them
 * back off for every guide, as the checkbox's default was.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "guide_templates"
    DROP COLUMN IF EXISTS "show_on_home";

    ALTER TABLE "_guide_templates_v"
    DROP COLUMN IF EXISTS "version_show_on_home";
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "guide_templates"
    ADD COLUMN IF NOT EXISTS "show_on_home" boolean DEFAULT FALSE;

    ALTER TABLE "_guide_templates_v"
    ADD COLUMN IF NOT EXISTS "version_show_on_home" boolean DEFAULT FALSE;
  `);
}
