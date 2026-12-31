import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres';

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    ADD COLUMN "feature_flags_enable_expert_view" boolean DEFAULT FALSE;

    ALTER TABLE "_rds_v"
    ADD COLUMN "version_feature_flags_enable_expert_view" boolean DEFAULT FALSE;
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "rds"
    DROP COLUMN "feature_flags_enable_expert_view";

    ALTER TABLE "_rds_v"
    DROP COLUMN "version_feature_flags_enable_expert_view";
  `);
}
