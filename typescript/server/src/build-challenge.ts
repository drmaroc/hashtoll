/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { ALGORITHM, KEY_LENGTH, canonicalParameters, deriveKey, keyPrefixOf, type Challenge } from "./challenge.js";
import { hmacHex, toHex } from "./crypto.js";
import type { Settings } from "./settings.js";

/**
 * Builds and signs a challenge from given random parts, so that the protocol's `issue` case can be reproduced byte for
 * byte. In a file of its own because `CryptoKey` must stay out of the package's public types: a project that compiles
 * without the DOM library has no such global type.
 */
export async function buildChallenge(
  key: CryptoKey,
  settings: Settings,
  issuedAt: number,
  nonce: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  counter: number,
): Promise<Challenge> {
  const parameters = {
    algorithm: ALGORITHM,
    cost: settings.cost,
    data: { issuedAt },
    expiresAt: issuedAt + settings.expirySeconds,
    keyLength: KEY_LENGTH,
    keyPrefix: keyPrefixOf(await deriveKey(nonce, salt, counter, settings.cost)),
    nonce: toHex(nonce),
    salt: toHex(salt),
  };
  return { parameters, signature: await hmacHex(key, canonicalParameters(parameters)) };
}
