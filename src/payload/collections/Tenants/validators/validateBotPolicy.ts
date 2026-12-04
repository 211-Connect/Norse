import { validateBotPolicy } from '@/lib/bot-policy';

/** `tenants.seo.botPolicy`: preset, category and bot overrides only. */
export function validateBotPolicyField(value: unknown): true | string {
  const errors = validateBotPolicy(value);
  return errors.length ? errors.join(' ') : true;
}
