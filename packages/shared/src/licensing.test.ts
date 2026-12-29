import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  COMMUNITY_ENTITLEMENTS,
  LEASE_PROFILE_VERSION,
  queryLicenseDaemon,
  resolveEffectiveEntitlements,
  type TrustKeyRecord,
  verifySignedLeaseToken,
} from './licensing.js';

function createTestSignedLease(overrides?: { iat?: number; exp?: number; graceUntil?: number; tier?: string }) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const kid = 'sd-lease-test-1';
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    iss: 'https://license.serverdesk.io',
    aud: 'serverdesk-panel',
    jti: crypto.randomUUID(),
    sub: 'act-1',
    licenseId: 'lic-1',
    kid,
    profileVersion: LEASE_PROFILE_VERSION,
    tier: overrides?.tier ?? 'reseller',
    entitlements: {
      maxUsers: -1,
      resellers: true,
      packages: true,
      kvm: false,
      whitelabel: true,
      billingSync: true,
    },
    entitlementsVersion: 1,
    challengeNonce: 'nonce-123',
    iat: overrides?.iat ?? nowSec - 60,
    exp: overrides?.exp ?? nowSec + 3600,
    graceUntil: overrides?.graceUntil ?? nowSec + 72 * 3600,
  };
  const headerB64 = Buffer.from(
    JSON.stringify({ alg: 'EdDSA', typ: 'SD-LEASE', kid, prof: LEASE_PROFILE_VERSION }),
    'utf8',
  ).toString('base64url');
  const bodyB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto.sign(null, Buffer.from(`${headerB64}.${bodyB64}`, 'utf8'), privateKey).toString('base64url');
  const token = `${headerB64}.${bodyB64}.${sigB64}`;
  const trustKeys: TrustKeyRecord[] = [
    {
      kid,
      role: 'lease',
      algorithm: 'Ed25519',
      profileVersion: LEASE_PROFILE_VERSION,
      publicKeyPem: publicKey,
      status: 'active',
    },
  ];
  return { token, trustKeys, payload };
}

test('Community defaults apply when no signed lease exists while workloads & security patches stay active', () => {
  const state = resolveEffectiveEntitlements({ signedToken: null, trustedKeys: [] });
  assert.equal(state.tier, 'community');
  assert.deepEqual(state.entitlements, COMMUNITY_ENTITLEMENTS);
  assert.equal(state.entitlements.maxUsers, 3);
  assert.equal(state.entitlements.resellers, false);
  assert.equal(state.hostedWorkloadsActive, true);
  assert.equal(state.securityPatchesAllowed, true);
});

test('Signed Ed25519 lease unlocks Pro/Reseller entitlements and rejects tampered tokens', () => {
  const { token, trustKeys } = createTestSignedLease();
  const verified = verifySignedLeaseToken(token, trustKeys);
  assert.equal(verified.valid, true);

  const state = resolveEffectiveEntitlements({ signedToken: token, trustedKeys: trustKeys });
  assert.equal(state.continuity, 'valid');
  assert.equal(state.entitlements.resellers, true);
  assert.equal(state.entitlements.maxUsers, -1);

  // Tamper payload
  const parts = token.split('.');
  const tamperedBody = Buffer.from(JSON.stringify({ ...verified.valid && verified.payload, tier: 'enterprise' })).toString(
    'base64url',
  );
  const tampered = `${parts[0]}.${tamperedBody}.${parts[2]}`;
  const rejected = resolveEffectiveEntitlements({ signedToken: tampered, trustedKeys: trustKeys });
  assert.equal(rejected.continuity, 'grace_expired');
  assert.deepEqual(rejected.entitlements, COMMUNITY_ENTITLEMENTS);
});

test('Outage grace, grace expiry, clock uncertainty, and revocation continuity behavior', () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const { token, trustKeys } = createTestSignedLease({
    iat: nowSec - 7200,
    exp: nowSec - 60, // expired 1m ago
    graceUntil: nowSec + 3600, // still inside 72h grace
  });

  // In grace window
  const graceState = resolveEffectiveEntitlements({ signedToken: token, trustedKeys: trustKeys, nowSec });
  assert.equal(graceState.continuity, 'grace');
  assert.equal(graceState.operatorWarning, true);
  assert.equal(graceState.entitlements.resellers, true);
  assert.equal(graceState.hostedWorkloadsActive, true);

  // Uncertain clock blocks premium privileges
  const clockState = resolveEffectiveEntitlements({
    signedToken: token,
    trustedKeys: trustKeys,
    nowSec,
    clockUncertain: true,
  });
  assert.equal(clockState.continuity, 'grace_expired');
  assert.deepEqual(clockState.entitlements, COMMUNITY_ENTITLEMENTS);
  assert.equal(clockState.hostedWorkloadsActive, true);
  assert.equal(clockState.securityPatchesAllowed, true);

  // Grace expired restricts new premium changes while preserving workloads & security patches
  const expiredState = resolveEffectiveEntitlements({
    signedToken: token,
    trustedKeys: trustKeys,
    nowSec: nowSec + 7200,
  });
  assert.equal(expiredState.continuity, 'grace_expired');
  assert.deepEqual(expiredState.entitlements, COMMUNITY_ENTITLEMENTS);
  assert.equal(expiredState.hostedWorkloadsActive, true);

  // Revoked restricts new premium changes while preserving workloads & security patches
  const revokedState = resolveEffectiveEntitlements({
    signedToken: token,
    trustedKeys: trustKeys,
    nowSec,
    daemonContinuity: 'revoked',
  });
  assert.equal(revokedState.continuity, 'revoked');
  assert.deepEqual(revokedState.entitlements, COMMUNITY_ENTITLEMENTS);
  assert.equal(revokedState.hostedWorkloadsActive, true);
  assert.equal(revokedState.securityPatchesAllowed, true);
});

test('queryLicenseDaemon reads and independently verifies signed lease over Unix socket IPC', async () => {
  const { token, trustKeys } = createTestSignedLease();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sd-ipc-test-'));
  const sockPath = path.join(tmpDir, 'license.sock');

  const server = net.createServer((socket) => {
    socket.on('data', () => {
      socket.write(
        `${JSON.stringify({
          ok: true,
          continuity: 'valid',
          signedToken: token,
          trustKeysJson: JSON.stringify(trustKeys),
          reachable: true,
        })}\n`,
      );
    });
  });

  await new Promise<void>((resolve) => server.listen(sockPath, resolve));
  try {
    const state = await queryLicenseDaemon({ socketPath: sockPath });
    assert.equal(state.continuity, 'valid');
    assert.equal(state.entitlements.resellers, true);
    assert.equal(state.entitlements.packages, true);
  } finally {
    server.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
