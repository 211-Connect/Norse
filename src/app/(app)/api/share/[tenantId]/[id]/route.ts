import { withOptionalCustomBasePath } from '@/app/(app)/shared/lib/utils';

/** A relative `Location`: the server does not know its public address. */
const redirectTo = (path: string) =>
  new Response(null, {
    status: 302,
    headers: { Location: withOptionalCustomBasePath(path) },
  });

/**
 * @deprecated Old short URLs only, which have `/api` and the tenant ID in the
 * path. Sends the visitor to the current one (`/share/<id>`), which checks
 * the login wall and where the link leads.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; tenantId?: string }> },
) {
  const { id } = await params;
  return redirectTo(`/share/${encodeURIComponent(id)}`);
}

export async function POST() {
  return new Response(null, { status: 405, headers: { Allow: 'GET' } });
}
