import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTotpUri,
  computeTotpCode,
  generateRecoveryCodes,
  generateTotpSecret,
  verifyTotpCode,
} from './totp.js';

test('TOTP generate, compute, and verify within window', () => {
  const secret = generateTotpSecret();
  const now = 1_760_000_000_000;
  const code = computeTotpCode(secret, now);
  assert.match(code, /^\d{6}$/);

  const matchedStep = verifyTotpCode(secret, code, { timestampMs: now });
  assert.equal(matchedStep, Math.floor(now / 1000 / 30));

  // Still valid 25 seconds later within +/-1 window
  const matchedAdjacent = verifyTotpCode(secret, code, { timestampMs: now + 25_000 });
  assert.notEqual(matchedAdjacent, null);

  // Invalid code rejected
  assert.equal(verifyTotpCode(secret, '000000', { timestampMs: now, window: 0 }), null);
});

test('buildTotpUri produces valid otpauth URL', () => {
  const uri = buildTotpUri({ secret: 'JBSWY3DPEHPK3PXP', accountName: 'owner@example.com' });
  assert.ok(uri.startsWith('otpauth://totp/ServerDesk%3Aowner%40example.com?'));
  assert.ok(uri.includes('secret=JBSWY3DPEHPK3PXP'));
});

test('generateRecoveryCodes produces formatted unique codes', () => {
  const codes = generateRecoveryCodes(8);
  assert.equal(codes.length, 8);
  for (const code of codes) {
    assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  }
});
