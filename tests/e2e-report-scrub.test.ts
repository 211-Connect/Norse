import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';

const root = path.join(import.meta.dirname, '..');
const workflow = readFileSync(
  path.join(root, '.github/workflows/e2e-tests.yaml'),
  'utf8',
);

const FAKE_SECRETS = {
  TEST_USER_PASSWORD: 'made-up pass&word+1!',
  TEST_CMS_PASSWORD: 'made-up "cms" pass',
  ARCJET_E2E_BYPASS_TOKEN: 'made-up-bypass-token-0123456789',
};

const step = (name: string) =>
  workflow.split(/\n {6}- name: /).find((block) => block.startsWith(name)) ??
  '';

const scrubStep = step('Mask secrets in the reports');

const zipOf = `
import io, sys, zipfile
target = io.BytesIO()
with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as archive:
    archive.writestr('entry', sys.stdin.buffer.read())
sys.stdout.buffer.write(target.getvalue())
`;
const readAll = `
import base64, io, pathlib, re, sys, zipfile
def plain(data):
    if data.startswith(b'PK'):
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            return b''.join(plain(archive.read(name)) for name in archive.namelist())
    return data + b''.join(plain(base64.b64decode(found)) for found in re.findall(rb'base64,([A-Za-z0-9+/=]+)', data))
for file in pathlib.Path(sys.argv[1]).rglob('*'):
    if file.is_file():
        sys.stdout.buffer.write(plain(file.read_bytes()))
`;

const python = (code: string, args: string[] = [], input?: string | Buffer) =>
  execFileSync('python3', ['-c', code, ...args], { input });

function writeLeakingReport(folder: string) {
  const { TEST_USER_PASSWORD, TEST_CMS_PASSWORD, ARCJET_E2E_BYPASS_TOKEN } =
    FAKE_SECRETS;
  const report = path.join(folder, 'playwright-report');
  mkdirSync(path.join(report, 'data'), { recursive: true });
  const embedded = python(
    zipOf,
    [],
    JSON.stringify({ title: `Fill "${TEST_USER_PASSWORD}"` }),
  ).toString('base64');
  writeFileSync(
    path.join(report, 'index.html'),
    `<template id="playwrightReportBase64">data:application/zip;base64,${embedded}</template>`,
  );
  const trace = [
    new URLSearchParams({ password: TEST_USER_PASSWORD }).toString(),
    JSON.stringify({ password: TEST_CMS_PASSWORD }),
    `x-norse-e2e-bypass: ${ARCJET_E2E_BYPASS_TOKEN}`,
  ].join('\n');
  writeFileSync(
    path.join(report, 'data', 'trace.zip'),
    python(zipOf, [], trace),
  );
  writeFileSync(
    path.join(report, 'data', 'error.md'),
    `fill("${TEST_USER_PASSWORD}")`,
  );
  return report;
}

describe('e2e reports are published without secrets', () => {
  test('no password or token is left in the report that CI uploads', () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'report-'));
    const report = writeLeakingReport(folder);

    const command = /run: (python3 [^\n]+)/.exec(scrubStep)?.[1];
    if (command) {
      execFileSync(
        'bash',
        ['-ec', command.replaceAll('scripts/', `${root}/scripts/`)],
        {
          cwd: folder,
          env: { ...process.env, ...FAKE_SECRETS },
        },
      );
    }

    const published = python(readAll, [report]).toString();
    const left = [
      FAKE_SECRETS.TEST_USER_PASSWORD,
      new URLSearchParams({ p: FAKE_SECRETS.TEST_USER_PASSWORD })
        .toString()
        .slice(2),
      JSON.stringify(FAKE_SECRETS.TEST_CMS_PASSWORD).slice(1, -1),
      FAKE_SECRETS.ARCJET_E2E_BYPASS_TOKEN,
    ].filter((secret) => published.includes(secret));
    assert.deepEqual(left, [], 'secrets are still in the published report');
    assert.match(published, /\*\*\*/);
  });

  test('a report that the mask step cannot open is not published', () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'report-'));
    const report = path.join(folder, 'playwright-report');
    mkdirSync(report);
    writeFileSync(path.join(report, 'index.html'), '<html>other form</html>');

    assert.throws(() =>
      execFileSync(
        'python3',
        [`${root}/scripts/scrub-report-secrets.py`, report],
        { env: { ...process.env, ...FAKE_SECRETS }, stdio: 'pipe' },
      ),
    );
    assert.equal(existsSync(report), false);
  });

  test('the upload runs only after the mask step passed', () => {
    assert.match(scrubStep, /id: mask-secrets/);
    assert.match(scrubStep, /if: always\(\)/);
    assert.match(
      step('Upload Playwright report'),
      /if: always\(\) && steps\.mask-secrets\.outcome == 'success'/,
    );
    assert.ok(
      workflow.indexOf('name: Mask secrets') >
        workflow.indexOf('name: Run Arcjet protection tests'),
    );
  });

  test('each secret that the job gets has a name that the mask step reads', () => {
    const names = [...workflow.matchAll(/^\s+(\w+): \$\{\{ secrets\./gm)].map(
      (match) => match[1],
    );
    assert.ok(names.length > 0);
    assert.deepEqual(
      names.filter((name) => !/(PASSWORD|TOKEN|SECRET)$/.test(name)),
      [],
    );
  });
});
