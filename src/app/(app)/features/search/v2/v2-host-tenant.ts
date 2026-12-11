export const DEFAULT_V2_LOCALE = 'en';

export type V2HostConfig = {
  tenantId: string;
  featureFlags: { enableV2Api?: boolean };
  i18n: { locales: readonly string[] };

  search?: {
    radiusMatch?: unknown;
    unlocatedInAreaSearch?: unknown;
    defaultRadius?: unknown;
    groupV2ByService?: unknown;
    typedTownV2?: unknown;

    searchEngine?: 'classic' | 'hybrid' | 'ai_classification';
    resultsLimit?: number;
  };
};

export type V2HostTenant =
  | {
      ok: true;
      tenantId: string;
      locale: string;
      search: V2HostConfig['search'];
    }
  | { ok: false; status: 400 | 404; error: string };

export async function resolveV2HostTenant(
  locale: string | null,
  deps: {
    getConfig: (locale: string) => Promise<V2HostConfig>;
    isValidLocale: (locale: unknown) => boolean;
  },
): Promise<V2HostTenant> {
  const wanted = locale || DEFAULT_V2_LOCALE;
  if (!deps.isValidLocale(wanted)) {
    return { ok: false, status: 400, error: 'Invalid locale' };
  }
  const config = await deps.getConfig(wanted);
  if (!config.featureFlags.enableV2Api) {
    return { ok: false, status: 404, error: 'Not found' };
  }
  if (!config.i18n.locales.includes(wanted)) {
    return { ok: false, status: 404, error: 'Not found' };
  }
  return {
    ok: true,
    tenantId: config.tenantId,
    locale: wanted,
    search: config.search,
  };
}
