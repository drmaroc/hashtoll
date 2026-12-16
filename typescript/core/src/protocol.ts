/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The messages of the hashtoll protocol (`protocol/README.md` at the root of the repository): the challenge a server
 * issues and the answer a client sends back.
 *
 * @module
 */

/** The one algorithm of the protocol. */
export const ALGORITHM = "PBKDF2/SHA-256";

/** The length of the derived key, in bytes. */
export const KEY_LENGTH = 32;

/** The default name of the form field, and of the JSON member, that carries the answer. */
export const ANSWER_FIELD = "hashtoll";

/** The default name of the request header that carries the answer. */
export const ANSWER_HEADER = "Hashtoll";

/** What the server signed: the work to do and when the challenge expires. */
export interface ChallengeParameters {
  /** Always {@link ALGORITHM}. */
  readonly algorithm: string;
  /** PBKDF2 iterations for each try. */
  readonly cost: number;
  /** When the challenge was issued, in Unix seconds. */
  readonly data: { readonly issuedAt: number };
  /** When the challenge expires, in Unix seconds. */
  readonly expiresAt: number;
  /** Always {@link KEY_LENGTH}. */
  readonly keyLength: number;
  /** The start of the derived key to find: 32 lowercase hex characters. */
  readonly keyPrefix: string;
  /** 16 random bytes, as 32 lowercase hex characters. */
  readonly nonce: string;
  /** 16 random bytes, as 32 lowercase hex characters. */
  readonly salt: string;
}

/** A challenge, as the server's challenge endpoint returns it. Send it back unchanged in the answer. */
export interface Challenge {
  readonly parameters: ChallengeParameters;
  /** The server's signature of the parameters: 64 lowercase hex characters. */
  readonly signature: string;
}

/** The result of the work: the counter found and the key it derives. */
export interface Solution {
  /** The counter whose derived key starts with the challenge's `keyPrefix`. */
  readonly counter: number;
  /** The derived key, as 64 lowercase hex characters. */
  readonly derivedKey: string;
  /** How long solving took, in milliseconds. Optional; the server ignores it. */
  readonly time?: number;
}

const HEX_32 = /^[0-9a-f]{32}$/;
const HEX_64 = /^[0-9a-f]{64}$/;

/**
 * Tells whether a value is a challenge this client can solve: the shape of section 1 of the protocol, with the
 * protocol's algorithm and key length. Members the protocol does not define make it unsolvable too, since the server
 * would refuse the answer.
 *
 * @param value - a value parsed from JSON
 * @returns whether `value` is a {@link Challenge}
 */
export function isChallenge(value: unknown): value is Challenge {
  if (!isObject(value) || !hasExactly(value, ["parameters", "signature"])) return false;
  const { parameters: p, signature } = value;
  return (
    typeof signature === "string" &&
    HEX_64.test(signature) &&
    isObject(p) &&
    hasExactly(p, ["algorithm", "cost", "data", "expiresAt", "keyLength", "keyPrefix", "nonce", "salt"]) &&
    p.algorithm === ALGORITHM &&
    p.keyLength === KEY_LENGTH &&
    isPositiveInteger(p.cost) &&
    isPositiveInteger(p.expiresAt) &&
    isObject(p.data) &&
    hasExactly(p.data, ["issuedAt"]) &&
    isPositiveInteger(p.data.issuedAt) &&
    typeof p.keyPrefix === "string" &&
    HEX_32.test(p.keyPrefix) &&
    typeof p.nonce === "string" &&
    HEX_32.test(p.nonce) &&
    typeof p.salt === "string" &&
    HEX_32.test(p.salt)
  );
}

/**
 * Encodes the answer a form sends: `base64(JSON {challenge, solution})`, as section 2 of the protocol writes it.
 *
 * @param challenge - the challenge exactly as received
 * @param solution - the solution found for it
 * @returns the answer, in standard base64 with padding
 */
export function encodeAnswer(challenge: Challenge, solution: Solution): string {
  const json = JSON.stringify({
    challenge: { parameters: challenge.parameters, signature: challenge.signature },
    solution:
      solution.time === undefined
        ? { counter: solution.counter, derivedKey: solution.derivedKey }
        : { counter: solution.counter, derivedKey: solution.derivedKey, time: solution.time },
  });
  let binary = "";
  for (const byte of new TextEncoder().encode(json)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactly(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
