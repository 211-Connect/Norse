import { NextResponse } from 'next/server';
import { Twilio } from 'twilio';

import { createLogger } from '@/lib/logger';
import {
  consumeEndpointLimit,
  guardRoute,
  isCrossSite,
  requestTenantHosts,
} from '@/lib/public-endpoint';
import { shareSmsText, toUsCaPhone } from '@/lib/public-endpoint/share-sms';
import { trackDependency } from '@/lib/telemetry/dependency';

const log = createLogger('share');

const emsUrl = process.env.EMS_SERVICE_URL;
if (!emsUrl) {
  log.warn('EMS_SERVICE_URL is not configured. EMS provider will not work.');
}

interface SendSmsBody {
  phoneNumber: string;
  message: string;
}

/** A failed send. Never carries the provider's text: it can quote the phone. */
class ProviderError extends Error {
  constructor(
    message: string,
    readonly code?: number | string | null,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

async function sendViaTwilio(
  data: SendSmsBody,
  config: {
    accountSid: string;
    apiKey: string;
    apiKeySid: string;
    phoneNumber: string;
  },
) {
  const twilioClient = new Twilio(config.apiKeySid, config.apiKey, {
    accountSid: config.accountSid,
  });

  const result = await twilioClient.messages.create({
    body: data.message,
    from: config.phoneNumber,
    to: data.phoneNumber,
  });

  if (result.errorCode || result.errorMessage) {
    throw new ProviderError('Twilio refused the message', result.errorCode);
  }

  log.debug('Message sent via Twilio');

  return { success: true };
}

async function sendViaEMS(
  data: SendSmsBody,
  config: {
    apiKey: string;
    shortCode: string;
    keyword: string;
  },
) {
  if (!emsUrl) {
    throw new Error('EMS_SERVICE_URL is not configured');
  }

  const formData = new URLSearchParams();
  formData.append('api_key', config.apiKey);
  formData.append('api_v', '1');
  formData.append('phone_numbers', data.phoneNumber);
  formData.append('shortcode', config.shortCode);
  formData.append('keyword', config.keyword);
  formData.append('message', data.message);

  const response = await trackDependency('ems', 'share', () =>
    fetch(emsUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formData.toString(),
    }),
  );

  if (!response.ok) {
    throw new ProviderError('EMS API request failed', response.status);
  }

  const result = await response.json();

  if (result.fail && result.fail.length > 0) {
    throw new ProviderError('EMS could not send to the number');
  }

  if (
    result.success &&
    Array.isArray(result.success) &&
    result.success.length === 1
  ) {
    log.debug('Message sent via EMS');

    return { success: true };
  }

  throw new ProviderError('Unexpected EMS API response format');
}

const refuse = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/**
 * Texts a link to a page of this site, from the Share dialog. Anyone can call
 * it, and each text costs the tenant money, so (see
 * docs/public-endpoint-protection.md) the tenant is the host's, the text is
 * rebuilt from a title and a link to the tenant's own site, numbers outside
 * the US and Canada are refused, and every sender, number and tenant has an
 * hourly limit.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ tenantId?: string }> },
) {
  if (isCrossSite(request)) return refuse('Forbidden', 403);

  const { tenantId: clientTenantId } = await params;
  const guard = await guardRoute({
    endpoint: 'sms',
    access: 'any-public-page',
    clientTenantId: clientTenantId ?? '',
    arcjetPath: '/api/share',
    method: 'POST',
  });
  if (guard instanceof Response) return guard;
  const { tenantId, tenant } = guard;

  const body: unknown = await request.json().catch(() => null);
  const { phoneNumber, message } = (body ?? {}) as Record<string, unknown>;

  const phone = toUsCaPhone(phoneNumber);
  if (!phone) return refuse('Invalid phone number', 400);

  const text = shareSmsText(message, await requestTenantHosts(tenant));
  if (!text) return refuse('Invalid message', 400);

  const provider = tenant.sms?.smsProvider;
  const twilio = tenant.sms?.twilio;
  const ems = tenant.sms?.ems;
  let send: () => Promise<unknown>;

  if (
    provider === 'Twilio' &&
    twilio?.accountSid &&
    twilio.apiKey &&
    twilio.apiKeySid &&
    twilio.phoneNumber
  ) {
    const config = {
      accountSid: twilio.accountSid,
      apiKey: twilio.apiKey,
      apiKeySid: twilio.apiKeySid,
      phoneNumber: twilio.phoneNumber,
    };
    send = () => sendViaTwilio({ phoneNumber: phone, message: text }, config);
  } else if (
    provider === 'EMS' &&
    ems?.apiKey &&
    ems.shortCode &&
    ems.keyword
  ) {
    const config = {
      apiKey: ems.apiKey,
      shortCode: ems.shortCode,
      keyword: ems.keyword,
    };
    // EMS gets the number as typed, as it always has.
    const typed = String(phoneNumber).trim();
    send = () => sendViaEMS({ phoneNumber: typed, message: text }, config);
  } else {
    log.error({ tenantId, provider }, 'SMS is not configured for tenant');
    return refuse('SMS is not configured', 500);
  }

  if (!(await consumeEndpointLimit('sms', tenantId, phone))) {
    log.warn({ tenantId }, 'SMS limit reached');
    return refuse('Too many requests', 429);
  }

  try {
    await send();
    return NextResponse.json({ message: 'Message sent!' }, { status: 200 });
  } catch (error) {
    // Name and code only: a provider's error message can quote the number.
    const { name, code, status } = error as {
      name?: string;
      code?: unknown;
      status?: unknown;
    };
    log.error(
      {
        provider,
        tenantId,
        error: name,
        code,
        status,
        ...(error instanceof ProviderError && { reason: error.message }),
      },
      'Sending an SMS failed',
    );
    return refuse('Message could not be sent', 502);
  }
}

export async function GET() {
  return NextResponse.json({ error: 'Not found' }, { status: 404 });
}
