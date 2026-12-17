import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const DIR = path.join(process.cwd(), 'src/payload/migrations/postgres');
/** Run by hand after a release (see its README); their drops are intended. */
const DESTRUCTIVE_DIR = path.join(DIR, 'destructive');

const migrationNames = () =>
  readdirSync(DIR)
    .filter((file) => /^\d{8}_\d{6}_.+\.ts$/.test(file))
    .map((file) => file.replace(/\.ts$/, ''))
    .sort();

const upBody = (source: string) =>
  source.split(/export async function down/)[0] ?? source;

const createdTables = (sql: string) =>
  [...sql.matchAll(/CREATE TABLE(?: IF NOT EXISTS)? "(\w+)"/g)].map(
    (match) => match[1],
  );

const addedColumns = (sql: string) =>
  [
    ...sql.matchAll(
      /ALTER TABLE "(\w+)"\s+((?:ADD COLUMN[^;]*?(?:,|;|$)\s*)+)/g,
    ),
  ].flatMap(([, table, adds]) =>
    [...adds.matchAll(/ADD COLUMN(?: IF NOT EXISTS)? "(\w+)"/g)].map(
      (column) => ({ table, column: column[1] }),
    ),
  );

const droppedTables = (sql: string) =>
  [...sql.matchAll(/DROP TABLE(?: IF EXISTS)? "(\w+)"/g)].map(
    (match) => match[1],
  );

const droppedColumns = (sql: string) =>
  [
    ...sql.matchAll(
      /ALTER TABLE "(\w+)"\s+DROP COLUMN(?: IF EXISTS)? "(\w+)"/g,
    ),
  ].map(([, table, column]) => `${table}.${column}`);

test('the newest snapshot holds every migration table and column', () => {
  const names = migrationNames();
  const newest = names[names.length - 1];
  const snapshot = JSON.parse(
    readFileSync(path.join(DIR, `${newest}.json`), 'utf8'),
  ) as {
    tables: Record<string, { name: string; columns: Record<string, unknown> }>;
  };
  const tables = new Map(
    Object.values(snapshot.tables).map((table) => [table.name, table.columns]),
  );

  const missing: string[] = [];
  const gone = new Set<string>();
  const goneTables = new Set<string>();
  const dropping = [
    ...names.map((name) => path.join(DIR, `${name}.ts`)),
    ...readdirSync(DESTRUCTIVE_DIR)
      .filter((file) => file.endsWith('.ts'))
      .map((file) => path.join(DESTRUCTIVE_DIR, file)),
  ];
  for (const file of dropping) {
    const sql = upBody(readFileSync(file, 'utf8'));
    droppedColumns(sql).forEach((entry) => gone.add(entry));
    droppedTables(sql).forEach((table) => goneTables.add(table));
  }
  for (const name of names) {
    const sql = upBody(readFileSync(path.join(DIR, `${name}.ts`), 'utf8'));
    for (const table of createdTables(sql)) {
      if (!goneTables.has(table) && !tables.has(table)) {
        missing.push(`${name}: table ${table}`);
      }
    }
    for (const { table, column } of addedColumns(sql)) {
      if (goneTables.has(table) || gone.has(`${table}.${column}`)) continue;
      if (!tables.get(table)?.[column]) {
        missing.push(`${name}: column ${table}.${column}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});
