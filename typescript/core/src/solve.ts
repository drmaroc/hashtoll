/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Challenge, Solution } from "./protocol.js";

/** The largest counter the protocol allows: an unsigned 32-bit integer. */
export const MAX_COUNTER = 0xffff_ffff;

/** Options of {@link solveChallenge}. */
export interface SolveOptions {
  /** Stops the search: the promise then rejects with the signal's reason. */
  readonly signal?: AbortSignal;
  /** The last counter to try; {@link MAX_COUNTER} by default. */
  readonly maxCounter?: number;
}

/**
 * Solves a challenge in the calling thread with Web Crypto: tries counters 0, 1, 2, … until the derived key starts
 * with the challenge's `keyPrefix` (section 2 of the protocol).
 *
 * Pages usually let the widget solve, which spreads the work over several workers and shows progress. This function is
 * for everything else: a native or command-line client, a test, a worker of the application's own.
 *
 * @param challenge - the challenge to solve
 * @param options - an abort signal and a counter limit
 * @returns the solution, with how long it took; `null` when no counter up to the limit works
 */
export async function solveChallenge(challenge: Challenge, options: SolveOptions = {}): Promise<Solution | null> {
  const { signal, maxCounter = MAX_COUNTER } = options;
  const { nonce, salt, cost, keyLength, keyPrefix } = challenge.parameters;
  const started = performance.now();
  const password = new Uint8Array(16 + 4);
  password.set(hexToBytes(nonce));
  const counterBytes = new DataView(password.buffer, 16, 4);
  const saltBytes = hexToBytes(salt);

  for (let counter = 0; counter <= Math.min(maxCounter, MAX_COUNTER); counter++) {
    signal?.throwIfAborted();
    counterBytes.setUint32(0, counter);
    const derivedKey = await deriveKey(password, saltBytes, cost, keyLength);
    if (derivedKey.startsWith(keyPrefix)) {
      return { counter, derivedKey, time: Math.round((performance.now() - started) * 10) / 10 };
    }
  }
  return null;
}

/**
 * Derives a key as the protocol does: `hex(PBKDF2(password, salt, cost, keyLength))` with HMAC-SHA-256.
 *
 * @param password - `nonce || uint32be(counter)`
 * @param salt - the salt's bytes
 * @param cost - PBKDF2 iterations
 * @param keyLength - the key's length in bytes
 * @returns the key as lowercase hex
 */
export async function deriveKey(
  password: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  cost: number,
  keyLength: number,
): Promise<string> {
  const key = await crypto.subtle.importKey("raw", password, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: cost },
    key,
    keyLength * 8,
  );
  return bytesToHex(new Uint8Array(bits));
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}
