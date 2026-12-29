import crypto from 'node:crypto';
import net from 'node:net';

export const LEASE_PROFILE_VERSION = 'v1.ed25519' as const;

export type ContinuityState = 'valid' | 'grace' | 'grace_expired' | 'revoked';

export interface LicenseEntitlements {
  maxUsers: number;
  resellers: boolean;
  packages: boolean;
  kvm: boolean;
  whitelabel: boolean;
  billingSync: boolean;
}

export const COMMUNITY_ENTITLEMENTS: LicenseEntitlements = {
  maxUsers: 3,
  resellers: false,
  packages: false,
  kvm: false,
  whitelabel: false,
  billingSync: false,
};

export interface TrustKeyRecord {
  kid: string;
  role: string;
  algorithm: string;
  profileVersion: string;
  publicKeyPem: string;
  status: 'active' | 'rotating' | 'retired';
}

export interface VerifiedLeasePayload {
  iss: string;
  aud: string;
  jti: string;
  sub: string;
  licenseId: string;
  kid: string;
  profileVersion: string;
  tier: string;
  entitlements: LicenseEntitlements;
  entitlementsVersion: number;
  challengeNonce: string;
  iat: number;
  exp: number;
  graceUntil: number;
}

export interface EffectiveLicenseState {
  continuity: ContinuityState;
  entitlements: LicenseEntitlements;
  tier: string;
  operatorWarning: boolean;
  hostedWorkloadsActive: true;
  securityPatchesAllowed: true;
  reason?: string;
}

export function verifySignedLeaseToken(
  token: string,
  trustedKeys: TrustKeyRecord[],
  expectedIssuer = 'https://license.serverdesk.io',
  expectedAudience = 'serverdesk-panel',
): { valid: true; payload: VerifiedLeasePayload } | { valid: false; reason: string } {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'malformed_token' };
  }
  const [headerB64, bodyB64, sigB64] = parts;
  let header: { alg?: string; kid?: string; prof?: string };
  let payload: VerifiedLeasePayload;
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, reason: 'invalid_json' };
  }

  if (
    header.alg !== 'EdDSA' ||
    header.prof !== LEASE_PROFILE_VERSION ||
    payload.profileVersion !== LEASE_PROFILE_VERSION
  ) {
    return { valid: false, reason: 'unsupported_profile' };
  }

  const key = trustedKeys.find(
    (k) => k.kid === header.kid && k.kid === payload.kid && k.status !== 'retired',
  );
  if (!key) {
    return { valid: false, reason: 'untrusted_kid' };
  }

  try {
    const ok = crypto.verify(
      null,
      Buffer.from(`${headerB64}.${bodyB64}`, 'utf8'),
      key.publicKeyPem,
      Buffer.from(sigB64, 'base64url'),
    );
    if (!ok) {
      return { valid: false, reason: 'invalid_signature' };
    }
  } catch {
    return { valid: false, reason: 'signature_verification_error' };
  }

  if (payload.iss !== expectedIssuer || payload.aud !== expectedAudience) {
    return { valid: false, reason: 'claims_mismatch' };
  }

  return { valid: true, payload };
}

export function resolveEffectiveEntitlements(input: {
  signedToken?: string | null;
  trustedKeys?: TrustKeyRecord[];
  nowSec?: number;
  clockUncertain?: boolean;
  daemonContinuity?: ContinuityState;
  expectedIssuer?: string;
  expectedAudience?: string;
}): EffectiveLicenseState {
  const nowSec = input.nowSec ?? Math.floor(Date.now() / 1000);

  if (!input.signedToken || !input.trustedKeys || input.trustedKeys.length === 0) {
    return {
      continuity: input.daemonContinuity === 'revoked' ? 'revoked' : 'grace_expired',
      entitlements: COMMUNITY_ENTITLEMENTS,
      tier: 'community',
      operatorWarning: false,
      hostedWorkloadsActive: true,
      securityPatchesAllowed: true,
      reason: 'no_signed_lease',
    };
  }

  const verified = verifySignedLeaseToken(
    input.signedToken,
    input.trustedKeys,
    input.expectedIssuer,
    input.expectedAudience,
  );
  if (!verified.valid) {
    return {
      continuity: 'grace_expired',
      entitlements: COMMUNITY_ENTITLEMENTS,
      tier: 'community',
      operatorWarning: true,
      hostedWorkloadsActive: true,
      securityPatchesAllowed: true,
      reason: verified.reason,
    };
  }

  const { payload } = verified;
  if (input.daemonContinuity === 'revoked') {
    return {
      continuity: 'revoked',
      entitlements: COMMUNITY_ENTITLEMENTS,
      tier: 'community',
      operatorWarning: true,
      hostedWorkloadsActive: true,
      securityPatchesAllowed: true,
      reason: 'license_revoked',
    };
  }

  if (input.clockUncertain || input.daemonContinuity === 'grace_expired' || nowSec > payload.graceUntil) {
    return {
      continuity: 'grace_expired',
      entitlements: COMMUNITY_ENTITLEMENTS,
      tier: 'community',
      operatorWarning: true,
      hostedWorkloadsActive: true,
      securityPatchesAllowed: true,
      reason: input.clockUncertain ? 'clock_uncertain' : 'grace_expired',
    };
  }

  if (nowSec > payload.exp) {
    return {
      continuity: 'grace',
      entitlements: payload.entitlements,
      tier: payload.tier,
      operatorWarning: true,
      hostedWorkloadsActive: true,
      securityPatchesAllowed: true,
      reason: 'using_signed_grace_window',
    };
  }

  return {
    continuity: 'valid',
    entitlements: payload.entitlements,
    tier: payload.tier,
    operatorWarning: false,
    hostedWorkloadsActive: true,
    securityPatchesAllowed: true,
  };
}

export interface DaemonIpcReply {
  ok: boolean;
  continuity: ContinuityState;
  signedToken?: string | null;
  trustKeysJson?: string;
  reachable?: boolean;
}

export async function queryLicenseDaemon(options?: {
  socketPath?: string;
  timeoutMs?: number;
  nowSec?: number;
}): Promise<EffectiveLicenseState> {
  const socketPath = options?.socketPath ?? process.env.SERVERDESK_LICENSE_SOCK ?? '/run/serverdesk/license.sock';
  const timeoutMs = options?.timeoutMs ?? 1500;

  return new Promise((resolve) => {
    const client = net.createConnection({ path: socketPath });
    let buffer = '';
    let settled = false;

    const finish = (state: EffectiveLicenseState) => {
      if (settled) return;
      settled = true;
      client.destroy();
      resolve(state);
    };

    const timer = setTimeout(() => {
      finish(resolveEffectiveEntitlements({ nowSec: options?.nowSec }));
    }, timeoutMs);

    client.on('connect', () => {
      client.write('{"op":"GET_LEASE"}\n');
    });

    client.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const nl = buffer.indexOf('\n');
      if (nl !== -1) {
        clearTimeout(timer);
        const line = buffer.slice(0, nl);
        try {
          const reply = JSON.parse(line) as DaemonIpcReply;
          const trustedKeys = reply.trustKeysJson
            ? (JSON.parse(reply.trustKeysJson) as TrustKeyRecord[])
            : [];
          finish(
            resolveEffectiveEntitlements({
              signedToken: reply.signedToken ?? null,
              trustedKeys,
              daemonContinuity: reply.continuity,
              nowSec: options?.nowSec,
            }),
          );
        } catch {
          finish(resolveEffectiveEntitlements({ nowSec: options?.nowSec }));
        }
      }
    });

    client.on('error', () => {
      clearTimeout(timer);
      finish(resolveEffectiveEntitlements({ nowSec: options?.nowSec }));
    });
  });
}
