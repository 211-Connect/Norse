'use client';

import { useFormFields } from '@payloadcms/ui';

import { relationId } from '@/payload/utilities/relationId';

/** The edited document's tenant id. */
export const useTenantId = (): string | null =>
  relationId(useFormFields(([fields]) => fields.tenant?.value));
