import {
  randomBytes,
  type ScryptOptions,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify<string, Buffer, number, ScryptOptions, Buffer>(
  scrypt,
);

const PARAMS = { N: 2 ** 17, r: 8, p: 1 };
const SALT_BYTES = 16;
const KEY_BYTES = 32;

function deriveKey(
  password: string,
  salt: Buffer,
  keyBytes: number,
  { N, r, p }: typeof PARAMS,
): Promise<Buffer> {
  // scrypt needs a little over 128 * N * r bytes, more than Node allows by default.
  const maxmem = 256 * N * r;
  return scryptAsync(password, salt, keyBytes, { N, r, p, maxmem });
}

// The parameters are stored with the hash, so that they can change later.
function formatPasswordHash(salt: Buffer, key: Buffer): string {
  const { N, r, p } = PARAMS;
  return [
    "scrypt",
    N,
    r,
    p,
    salt.toString("base64"),
    key.toString("base64"),
  ].join("$");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt, KEY_BYTES, PARAMS);
  return formatPasswordHash(salt, key);
}

export async function verifyPassword(
  password: string,
  passwordHash: string,
): Promise<boolean> {
  const [, N, r, p, salt = "", key = ""] = passwordHash.split("$");
  const expected = Buffer.from(key, "base64");
  const actual = await deriveKey(
    password,
    Buffer.from(salt, "base64"),
    expected.length,
    { N: Number(N), r: Number(r), p: Number(p) },
  );
  return timingSafeEqual(actual, expected);
}

/** Matches no password, but takes as long to verify as a real hash. */
export const unmatchableHash = formatPasswordHash(
  randomBytes(SALT_BYTES),
  randomBytes(KEY_BYTES),
);
