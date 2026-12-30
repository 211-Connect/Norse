import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { v2ApiSitesOn } from '../e2e/fixtures/tenants';
import { PROJECTS_OUTSIDE_CI } from '../e2e/projects-outside-ci';

process.env.E2E_TENANT_KEY = v2ApiSitesOn('dev')[0].key;
process.env.E2E_TENANT_ENV = 'dev';

let projects: string[] = [];

before(async () => {
  const { default: config } = await import('../playwright.config');
  projects = config.projects!.map((project) => project.name!);
});

const patternsCiRuns = readFileSync('.github/workflows/e2e-tests.yaml', 'utf8')
  .split('\n')
  .filter((line) => !line.trim().startsWith('#'))
  .flatMap((line) => [...line.matchAll(/--project=['"]?([\w*-]+)/g)])
  .map(([, pattern]) => pattern);

const matches = (pattern: string, name: string) =>
  new RegExp(`^${pattern.replaceAll('*', '.*')}$`).test(name);

const runsInCi = (name: string) =>
  patternsCiRuns.some((pattern) => matches(pattern, name));

test('every Playwright project runs in CI or is listed as an exception', () => {
  assert.deepEqual(
    projects.filter((name) => !runsInCi(name) && !PROJECTS_OUTSIDE_CI[name]),
    [],
    'add the project to .github/workflows/e2e-tests.yaml or, with the reason, to e2e/projects-outside-ci.ts',
  );
});

test('an exception names a project that exists and that CI does not run', () => {
  assert.deepEqual(
    Object.keys(PROJECTS_OUTSIDE_CI).filter(
      (name) => !projects.includes(name) || runsInCi(name),
    ),
    [],
  );
});

test('every project the workflow names exists', () => {
  assert.deepEqual(
    patternsCiRuns.filter(
      (pattern) => !projects.some((name) => matches(pattern, name)),
    ),
    [],
  );
});
