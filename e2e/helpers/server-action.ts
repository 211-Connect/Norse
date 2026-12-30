import type { Request } from '@playwright/test';

export function isServerAction(request: Request): boolean {
  return (
    request.method() === 'POST' && Boolean(request.headers()['next-action'])
  );
}
