import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function encodeBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) {
      throw new Error('Invalid base32 character in TOTP secret.');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * Generate a new 20-byte base32 TOTP secret.
 */
export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

/**
 * Build an `otpauth://` URI for authenticator apps.
 */
export function buildTotpUri(params: {
  secret: string;
  accountName: string;
  issuer?: string;
}): string {
  const issuer = params.issuer ?? 'ServerDesk';
  const label = encodeURIComponent(`${issuer}:${params.accountName}`);
  const query = new URLSearchParams({
    secret: params.secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

/**
 * Compute a 6-digit TOTP code for a given secret and unix timestamp (ms).
 */
export function computeTotpCode(secret: string, timestampMs = Date.now(), stepSeconds = 30): string {
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const key = decodeBase32(secret);
  const hmac = createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(code % 1_000_000).padStart(6, '0');
}

/**
 * Verify a 6-digit TOTP code within +/- `window` steps (default 1 = +/-30s).
 * Returns the matched time step counter to support replay prevention, or null if invalid.
 */
export function verifyTotpCode(
  secret: string,
  code: string,
  options?: { timestampMs?: number; stepSeconds?: number; window?: number },
): number | null {
  const normalized = code.trim();
  if (!/^\d{6}$/.test(normalized)) {
    return null;
  }

  const timestampMs = options?.timestampMs ?? Date.now();
  const stepSeconds = options?.stepSeconds ?? 30;
  const window = options?.window ?? 1;
  const baseCounter = Math.floor(timestampMs / 1000 / stepSeconds);

  for (let offset = -window; offset <= window; offset += 1) {
    const stepMs = (baseCounter + offset) * stepSeconds * 1000;
    const expected = computeTotpCode(secret, stepMs, stepSeconds);
    if (timingSafeEqual(Buffer.from(normalized), Buffer.from(expected))) {
      return baseCounter + offset;
    }
  }
  return null;
}

/**
 * Generate N human-readable single-use recovery codes (e.g. `ABCD-EFGH-IJKL`).
 */
export function generateRecoveryCodes(count = 8): string[] {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const bytes = randomBytes(12);
    let raw = '';
    for (let j = 0; j < 12; j += 1) {
      raw += alphabet[bytes[j] % alphabet.length];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`);
  }
  return codes;
}
