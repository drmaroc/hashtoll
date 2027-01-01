/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { pbkdf2, toHex } from "./crypto.js";

/** The only algorithm of the protocol. */
export const ALGORITHM = "PBKDF2/SHA-256";

/** The length of the derived key, in bytes. */
export const KEY_LENGTH = 32;

/** What the server signs: the work to do and when the challenge expires. */
export interface ChallengeParameters {
  /** Always `PBKDF2/SHA-256`. */
  readonly algorithm: string;
  /** PBKDF2 iterations for each try. */
  readonly cost: number;
  /** When the challenge was issued, in Unix seconds. */
  readonly data: { readonly issuedAt: number };
  /** When the challenge expires, in Unix seconds. */
  readonly expiresAt: number;
  /** Always 32. */
  readonly keyLength: number;
  /** The start of the derived key to find: 32 lowercase hex characters. */
  readonly keyPrefix: string;
  /** 16 random bytes, as 32 lowercase hex characters. */
  readonly nonce: string;
  /** 16 random bytes, as 32 lowercase hex characters. */
  readonly salt: string;
}

/** A challenge, to send to the client as JSON, unchanged. */
export interface Challenge {
  readonly parameters: ChallengeParameters;
  /** The server's signature of the parameters: 64 lowercase hex characters. */
  readonly signature: string;
}

/**
 * Writes the parameters in the protocol's canonical form, the text the server signs: every object's keys sorted, no
 * whitespace. The order is written out here, so it does not depend on how `p` was built.
 */
export function canonicalParameters(p: ChallengeParameters): string {
  return JSON.stringify({
    algorithm: p.algorithm,
    cost: p.cost,
    data: { issuedAt: p.data.issuedAt },
    expiresAt: p.expiresAt,
    keyLength: p.keyLength,
    keyPrefix: p.keyPrefix,
    nonce: p.nonce,
    salt: p.salt,
  });
}

/**
 * Derives the key for one counter: `PBKDF2(nonce || uint32be(counter), salt, cost, 32)`.
 *
 * @param counter - from 0 to 2^32 - 1
 */
export function deriveKey(
  nonce: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  counter: number,
  cost: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const password = new Uint8Array(nonce.length + 4);
  password.set(nonce);
  new DataView(password.buffer).setUint32(nonce.length, counter);
  return pbkdf2(password, salt, cost, KEY_LENGTH);
}

/** The key prefix a challenge carries: the first half of the derived key, in hex. */
export function keyPrefixOf(derivedKey: Uint8Array): string {
  return toHex(derivedKey.subarray(0, KEY_LENGTH / 2));
}
