import {
  getCurrentTenantEnv,
  getCurrentTenantKey,
  isV2SearchEnabledForCurrentTenant,
} from './fixtures/tenants';
import { expect, isV2SearchLive, test } from './helpers';

test('the version2Enabled field of the fixture matches the live site', () => {
  const tenant = `${getCurrentTenantKey()} ${getCurrentTenantEnv()}`;
  expect(
    isV2SearchEnabledForCurrentTenant(),
    `version2Enabled of ${tenant} in e2e/fixtures/tenants.ts differs from the live site config (enableV2Api is ${isV2SearchLive()}): update the field`,
  ).toBe(isV2SearchLive());
});
