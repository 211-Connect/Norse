'use server';

import { PrintableDirectoryPreviewResponseDto } from '@/lib/api/generated/data-contracts';
import { getApiHeaders, printableDirectoriesPublicApiClient } from '@/lib/api';
import { guardAction } from '@/lib/public-endpoint';
import { type PrintPreview, toPrintPreview } from '../../utils/listResource';
import { isValidLocale } from '@/payload/i18n/locales';

const MAX_SLUG_LENGTH = 300;

/**
 * A published directory's content, for its download link on the home page. A
 * public endpoint that returns resources, protected like
 * `getPrintableDirectoryData`. Null when refused or not found.
 */
export async function getPrintableDirectoryPublicPreview(
  slug: string,
  locale: string,
  clientTenantId: string,
): Promise<PrintPreview<PrintableDirectoryPreviewResponseDto> | null> {
  if (typeof slug !== 'string' || !slug || slug.length > MAX_SLUG_LENGTH) {
    return null;
  }
  if (!isValidLocale(locale)) return null;

  const guard = await guardAction({
    endpoint: 'print_directory',
    access: ['home'],
    clientTenantId,
    limit: 'print',
    arcjet: { route: 'print', path: `/${locale}` },
  });
  if (!guard.ok) return null;
  const { tenantId } = guard;

  try {
    const response =
      await printableDirectoriesPublicApiClient.printableDirectoryPublicControllerPreview(
        { slug, locale, tenant_id: tenantId, view: 'list' },
        {
          headers: await getApiHeaders(tenantId, locale),
          cache: 'no-store',
        },
      );

    if (!response.ok) {
      return null;
    }

    return toPrintPreview(response.data);
  } catch {
    return null;
  }
}
