import { ARCJET_SIGNALS_CSP } from '@/lib/arcjet/request';
import type { TenantBasicConfigResponse } from '@/types/tenantBasicConfig';
import { getOriginFromUrl } from '@/utils/getOriginFromUrl';

export function contentSecurityPolicyOf({
  nonce,
  isProduction,
  tags,
}: {
  nonce: string;
  isProduction: boolean;
  tags: TenantBasicConfigResponse['tags'];
}): string {
  const umamiScriptOrigin = getOriginFromUrl(
    process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL,
  );
  const arcjetScriptOrigin = getOriginFromUrl(
    process.env.NEXT_PUBLIC_ARCJET_SCRIPT_URL,
  );
  const matomoOrigin = getOriginFromUrl(tags?.matomoContainerUrl ?? undefined);
  const tagManagerFrameOrigin = tags?.gtmContainerId
    ? 'https://www.googletagmanager.com'
    : undefined;

  return `
    default-src 'self';
    script-src 'self' 'nonce-${nonce}' https://www.googletagmanager.com ${arcjetScriptOrigin ?? ''} ${ARCJET_SIGNALS_CSP.scriptSrc.join(' ')} ${umamiScriptOrigin ?? ''} ${matomoOrigin ?? ''} ${isProduction ? "'strict-dynamic'" : "'unsafe-eval' 'unsafe-inline'"};
    style-src 'self' 'unsafe-inline' https://api.mapbox.com https://fonts.googleapis.com;
    img-src 'self' blob: data: https://api.mapbox.com https://*.tiles.mapbox.com https://events.mapbox.com https://cdn.c211.io *.digitaloceanspaces.com *.feathr.co www.googletagmanager.com ${matomoOrigin ?? ''};
    font-src 'self' data: https://fonts.gstatic.com;
    connect-src 'self' data: https://api.mapbox.com https://*.tiles.mapbox.com https://events.mapbox.com *.digitaloceanspaces.com *.feathr.co https://*.google-analytics.com https://cdn.matomo.cloud https://api.c211.io https://maps.c211.io www.googletagmanager.com www.google.com ${arcjetScriptOrigin ?? ''} ${ARCJET_SIGNALS_CSP.connectSrc.join(' ')} ${umamiScriptOrigin ?? ''} ${matomoOrigin ?? ''} ${isProduction ? '' : 'http://localhost:* ws://localhost:*'};
    worker-src 'self' blob:;
    child-src 'self' blob:;
    frame-src 'self' blob: ${arcjetScriptOrigin ?? ''} ${ARCJET_SIGNALS_CSP.frameSrc.join(' ')} ${tagManagerFrameOrigin ?? ''};
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'self';
  `
    .replace(/\s{2,}/g, ' ')
    .trim();
}
