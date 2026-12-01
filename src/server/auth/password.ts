import { hash, verify } from '@node-rs/argon2';
import { z } from 'zod';
const common = new Set([
  'password123',
  'password1234',
  '1234567890',
  '12345678901',
  'qwerty12345',
  'letmein1234',
  'iloveyou123',
]);
export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters.')
  .max(128)
  .refine((v) => !common.has(v.toLowerCase()), 'Choose a less common password.');
// 2 = Argon2id in @node-rs/argon2's ambient const enum (not importable with isolatedModules).
export function hashPassword(password: string) {
  return hash(password, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
}
export function verifyPassword(passwordHash: string, password: string) {
  return verify(passwordHash, password).catch(() => false);
}
