import bcrypt from 'bcryptjs';
import { env } from '../config/env';

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, env.BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * A real bcrypt hash of a random value. Logins for unknown emails are checked against it so
 * they take as long as logins for real accounts (no account discovery through timing).
 */
export const TIMING_DUMMY_HASH = bcrypt.hashSync(
  'timing-equaliser-not-a-real-password',
  env.BCRYPT_COST,
);
