import { createHash, randomBytes } from 'node:crypto';

/** A URL-safe random token. 32 bytes = 256 bits (refresh tokens, PROJECT_CONTEXT §14). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Hex SHA-256. Used to store tokens: a database leak does not reveal usable tokens. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
