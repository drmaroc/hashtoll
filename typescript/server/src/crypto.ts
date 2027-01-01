/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

// The few primitives the protocol needs, over Web Crypto: the same in Node and in any other runtime that has it.

/** Imports a secret as an HMAC-SHA-256 key that cannot be exported again. */
export function importHmacKey(secret: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** `hex(HMAC-SHA-256(key, message))`, the message in UTF-8. */
export async function hmacHex(key: CryptoKey, message: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message))));
}

/** Tells whether `signature`, in hex, is the message's HMAC. Web Crypto compares them in constant time. */
export function verifyHmac(key: CryptoKey, signature: string, message: string): Promise<boolean> {
  return crypto.subtle.verify("HMAC", key, fromHex(signature), new TextEncoder().encode(message));
}

/** PBKDF2 with HMAC-SHA-256, giving `length` bytes. */
export async function pbkdf2(
  password: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  length: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey("raw", password, "PBKDF2", false, ["deriveBits"]);
  const algorithm = { name: "PBKDF2", hash: "SHA-256", salt, iterations };
  return new Uint8Array(await crypto.subtle.deriveBits(algorithm, key, length * 8));
}

/** Compares two strings in a time that depends on their lengths only, not on where they differ. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

/** A uniformly random integer from `min` to `max`, both included; the range holds at most 2^32 values. */
export function randomInteger(min: number, max: number): number {
  const range = max - min + 1;
  // Values past the last whole multiple of the range would make the small results likelier: draw again.
  const limit = 2 ** 32 - (2 ** 32 % range);
  for (;;) {
    const [draw] = crypto.getRandomValues(new Uint32Array(1));
    if (draw! < limit) return min + (draw! % range);
  }
}

/** Bytes as lowercase hex. */
export function toHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

/** The bytes of a hex string already known to be valid. */
export function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  return bytes;
}
