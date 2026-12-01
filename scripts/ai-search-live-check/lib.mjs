const ENGINE = /searchEngine\\*"\s*:\s*\\*"([a-z_]{1,30})(?=\\*")/g;
const TENANT = /tenantId\\*"\s*:\s*\\*"([0-9a-fA-F-]{36})/g;

function unique(html, re) {
  const found = new Set();
  for (const m of html.matchAll(re)) found.add(m[1]);
  return [...found].sort();
}

export function readPageConfig(html) {
  return { engines: unique(html, ENGINE), tenantIds: unique(html, TENANT) };
}

export function checkEngine(entry, pageConfig) {
  const { domain, tenantId, engine } = entry;
  const { engines, tenantIds } = pageConfig;
  if (engines.length === 0) return `${domain}: no searchEngine in page`;
  if (engines.length > 1) {
    return `${domain}: more than one searchEngine in page (${engines.join(', ')})`;
  }
  if (engines[0] !== engine) {
    return `${domain}: searchEngine is ${engines[0]}, expected ${engine}`;
  }
  if (!tenantIds.includes(tenantId))
    return `${domain}: tenant ${tenantId} not in page`;
  return null;
}

export function checkPredictResponse(domain, status, body) {
  if (status !== 200) return `${domain}: predict status ${status}`;
  const ok =
    body !== null &&
    typeof body === 'object' &&
    typeof body.scenario === 'string' &&
    body.scenario.length > 0;
  return ok ? null : `${domain}: predict 200 but no scenario`;
}

export function buildPredictRequest({
  baseUrl,
  tenantId,
  apiKey,
  query,
  locale,
}) {
  const base = baseUrl.replace(/\/+$/, '');
  const url =
    `${base}/search/predict?query=${encodeURIComponent(query)}` +
    `&top_k=150&locale=${encodeURIComponent(locale)}&tenant_id=${tenantId}`;
  return {
    url,
    headers: {
      'x-api-version': '1',
      'x-tenant-id': tenantId,
      'x-api-key': apiKey,
      'accept-language': locale,
      'user-agent': 'c211-ai-search-live-check',
    },
  };
}
