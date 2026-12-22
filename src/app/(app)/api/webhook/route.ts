import { NextResponse } from 'next/server';
import z from 'zod';

import { fetchWrapper } from '@/app/(app)/shared/lib/fetchWrapper';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';
import { createLogger } from '@/lib/logger';
import {
  guardRoute,
  isCrossSite,
  requestTenantHosts,
} from '@/lib/public-endpoint';
import {
  errorAlertEmbed,
  MAX_ALERT_BODY_BYTES,
} from '@/lib/public-endpoint/error-alert';

const log = createLogger('webhook');

const bodySchema = z.object({
  message: z.string().optional(),
  url: z.string().optional(),
});

const done = () => NextResponse.json('Done', { status: 200 });

/**
 * Forwards a browser error to the team's Discord channel. Anyone can call it,
 * so only the error message and the page's path are taken from the browser;
 * the site's name, icon and host come from its config, and alerts are limited
 * (docs/public-endpoint-protection.md).
 */
export async function POST(request: Request) {
  const webhookUrl = process.env.WEBHOOK_ALERT_URL;
  if (!webhookUrl) return done();
  if (isCrossSite(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const guard = await guardRoute({
    endpoint: 'webhook',
    // The error page can appear on any page, the sign-in page included.
    access: 'everyone',
    limit: 'webhook',
  });
  if (guard instanceof Response) return guard;

  const text = await request.text().catch(() => '');
  if (text.length > MAX_ALERT_BODY_BYTES) {
    return NextResponse.json({ error: 'Too large' }, { status: 413 });
  }

  try {
    const parsed = bodySchema.safeParse(JSON.parse(text));
    const { brand } = await getAppConfigWithoutHost(
      guard.tenant.defaultLocale ?? 'en',
    );

    await fetchWrapper(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        embeds: [
          errorAlertEmbed({
            message: parsed.data?.message,
            url: parsed.data?.url,
            brandName: brand?.name,
            faviconUrl: brand?.faviconUrl,
            hostname: (request.headers.get('host') ?? '').split(':')[0],
            hosts: await requestTenantHosts(guard.tenant),
          }),
        ],
        // An error message must never ping anyone.
        allowed_mentions: { parse: [] },
      },
      telemetry: { dependency: 'webhook', operation: 'alert' },
    });
    log.info({ tenantId: guard.tenantId }, 'Webhook forwarded to Discord');
  } catch (error) {
    log.error({ err: error }, 'Webhook handler error');
  }

  return done();
}
