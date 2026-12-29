import {
  type EffectiveLicenseState,
  type LicenseEntitlements,
  queryLicenseDaemon,
} from '@serverdesk/shared';

export async function getEffectiveLicenseState(): Promise<EffectiveLicenseState> {
  return queryLicenseDaemon({
    socketPath: process.env.SERVERDESK_LICENSE_SOCK ?? '/run/serverdesk/license.sock',
  });
}

export async function checkEntitlement(
  feature: keyof Omit<LicenseEntitlements, 'maxUsers'>,
): Promise<{ allowed: boolean; state: EffectiveLicenseState }> {
  const state = await getEffectiveLicenseState();
  return {
    allowed: Boolean(state.entitlements[feature]),
    state,
  };
}
