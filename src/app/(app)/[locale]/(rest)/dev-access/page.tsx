import { notFound } from 'next/navigation';
import type { Metadata } from 'next/types';

import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';
import { isDevAccessGateOn } from '@/lib/dev-access/config';
import { safeRedirectPath } from '@/lib/dev-access/gate';

import { DevAccessForm } from './dev-access-form';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/**
 * The dev access gate's page (docs/dev-access-gate.md): asks for an email,
 * then for the code sent to it. English only: it is for the team, on dev
 * deployments. A 404 where the gate is off.
 */
export default async function DevAccessPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ redirect?: string | string[] }>;
}) {
  if (!isDevAccessGateOn()) notFound();

  const [{ locale }, { redirect }] = await Promise.all([params, searchParams]);
  const appConfig = await getAppConfigWithoutHost(locale);

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div
        className="w-full max-w-sm space-y-6 rounded-lg border bg-white p-6 shadow-sm"
        data-testid="dev-access-gate"
      >
        <div className="space-y-2">
          {appConfig.brand.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={appConfig.brand.logoUrl}
              alt={appConfig.brand.name}
              className="mx-auto block h-10 w-auto"
            />
          ) : null}
          <h1 className="text-xl font-semibold">Development site</h1>
          <p className="text-muted-foreground text-sm">
            This is a test version of {appConfig.brand.name}. Sign in with the
            email address of your CMS account and we&apos;ll send you a code.
          </p>
        </div>
        <DevAccessForm
          redirectTo={safeRedirectPath(
            Array.isArray(redirect) ? redirect[0] : redirect,
          )}
        />
      </div>
    </main>
  );
}
