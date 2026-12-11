import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  readPageConfig,
  checkEngine,
  checkPredictResponse,
  buildPredictRequest,
} from './lib.mjs';

const UA = 'c211-ai-search-live-check';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function checkPages(tenants, failures) {
  for (const [i, entry] of tenants.entries()) {
    if (i > 0) await sleep(1000);
    const { domain } = entry;
    let failure;
    try {
      const res = await fetch(`https://${domain}/`, {
        redirect: 'follow',
        headers: { 'user-agent': UA },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status !== 200) {
        failure = `${domain}: page status ${res.status}`;
      } else {
        failure = checkEngine(entry, readPageConfig(await res.text()));
      }
    } catch (err) {
      failure = `${domain}: page request failed: ${err?.name ?? 'Error'}`;
    }
    if (failure) {
      console.log(`FAIL engine ${failure}`);
      failures.push(failure);
    } else {
      console.log(`PASS engine ${domain}`);
    }
  }
}

export async function checkPredict(tenants, failures) {
  const baseUrl = process.env.NORSE_API_BASE_URL;
  const apiKey = process.env.AI_LIVE_CHECK_API_KEY;
  if (!baseUrl || !apiKey || !baseUrl.startsWith('https://')) {
    const message =
      'predict check not run: NORSE_API_BASE_URL (https) or AI_LIVE_CHECK_API_KEY missing';
    if (process.env.GITHUB_EVENT_NAME === 'schedule') {
      console.log(`FAIL predict ${message}`);
      failures.push(message);
    } else {
      console.log(`::warning::${message}`);
    }
    return;
  }
  const seen = new Set();
  for (const { domain, tenantId } of tenants) {
    if (seen.has(tenantId)) continue;
    seen.add(tenantId);
    const { url, headers } = buildPredictRequest({
      baseUrl,
      tenantId,
      apiKey,
      query: 'help paying rent',
      locale: 'en',
    });
    let failure;
    let scenario = '';
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(15_000),
      });
      let body = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      failure = checkPredictResponse(domain, res.status, body);
      scenario = body?.scenario ?? '';
    } catch (err) {
      failure = `${domain}: predict request failed: ${err?.name ?? 'Error'}`;
    }
    if (failure) {
      console.log(`FAIL predict ${failure}`);
      failures.push(failure);
    } else {
      console.log(`PASS predict ${domain} scenario=${scenario}`);
    }
  }
}

async function main() {
  const tenants = JSON.parse(
    readFileSync(new URL('./tenants.json', import.meta.url), 'utf8'),
  );
  const failures = [];
  await checkPages(tenants, failures);
  await checkPredict(tenants, failures);
  for (const f of failures) console.log(`::error::${f}`);
  process.exit(failures.length > 0 ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
