import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  hashToken,
  verifyPassword,
} from './crypto.js';

const MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('encryptSecret and decryptSecret round-trip', () => {
  const plaintext = 'DATABASE_URL=postgres://user:pass@localhost:5432/db';
  const encrypted = encryptSecret(plaintext, MASTER_KEY);
  assert.ok(encrypted.startsWith('v1:'));
  assert.notEqual(encrypted, plaintext);
  const decrypted = decryptSecret(encrypted, MASTER_KEY);
  assert.equal(decrypted, plaintext);
});

test('decryptSecret fails with tampered ciphertext', () => {
  const encrypted = encryptSecret('secret-value', MASTER_KEY);
  const parts = encrypted.split(':');
  parts[3] = 'ff'.repeat(parts[3].length / 2);
  assert.throws(() => decryptSecret(parts.join(':'), MASTER_KEY));
});

test('hashPassword and verifyPassword', async () => {
  const hash = await hashPassword('CorrectHorseBatteryStaple123!');
  assert.equal(await verifyPassword('CorrectHorseBatteryStaple123!', hash), true);
  assert.equal(await verifyPassword('wrong-password', hash), false);
});

test('hashToken is deterministic SHA-256 hex', () => {
  const h1 = hashToken('abc');
  const h2 = hashToken('abc');
  assert.equal(h1.length, 64);
  assert.equal(h1, h2);
});
