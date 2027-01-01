/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

/** The values a server may set, described under "Settings" in the protocol. */
export interface Settings {
  /**
   * PBKDF2 iterations for each try. A client's expected work is about the secret counter times this; issuing and
   * checking cost the server one derivation of this many iterations each.
   */
  readonly cost: number;
  /** The smallest secret counter, inclusive. */
  readonly counterMin: number;
  /** The largest secret counter, inclusive; at most {@link MAX_COUNTER}. */
  readonly counterMax: number;
  /** How long a challenge can be answered after it is issued, in whole seconds. */
  readonly expirySeconds: number;
  /**
   * How soon after issue an answer is accepted at the earliest, in whole seconds; 0 turns the check off. Shorter than
   * the expiry. Read when an answer is checked, so a change applies to challenges already issued too.
   */
  readonly minimumSeconds: number;
}

/** The largest counter the protocol allows: it travels as 4 bytes. */
export const MAX_COUNTER = 0xffff_ffff;

/** The largest cost, the same as in the Java core. */
export const MAX_COST = 0x7fff_ffff;

/** The protocol's defaults. */
export const DEFAULT_SETTINGS: Settings = Object.freeze({
  cost: 5_000,
  counterMin: 5_000,
  counterMax: 10_000,
  expirySeconds: 600,
  minimumSeconds: 3,
});

/**
 * Completes the given settings with the defaults, and validates the result.
 *
 * @throws RangeError when a value is outside its limits
 */
export function resolveSettings(given: Partial<Settings> = {}): Settings {
  const settings: Settings = {
    cost: given.cost ?? DEFAULT_SETTINGS.cost,
    counterMin: given.counterMin ?? DEFAULT_SETTINGS.counterMin,
    counterMax: given.counterMax ?? DEFAULT_SETTINGS.counterMax,
    expirySeconds: given.expirySeconds ?? DEFAULT_SETTINGS.expirySeconds,
    minimumSeconds: given.minimumSeconds ?? DEFAULT_SETTINGS.minimumSeconds,
  };
  for (const [name, value] of Object.entries(settings)) {
    if (!Number.isSafeInteger(value)) throw new RangeError(`${name} must be a whole number`);
  }
  const { cost, counterMin, counterMax, expirySeconds, minimumSeconds } = settings;
  if (cost < 1 || cost > MAX_COST) throw new RangeError(`cost must be from 1 to ${MAX_COST}`);
  if (counterMin < 0 || counterMax < counterMin || counterMax > MAX_COUNTER) {
    throw new RangeError(`the counter range must satisfy 0 <= counterMin <= counterMax <= ${MAX_COUNTER}`);
  }
  if (expirySeconds < 1) throw new RangeError("expirySeconds must be at least 1");
  if (minimumSeconds < 0 || minimumSeconds >= expirySeconds) {
    throw new RangeError("minimumSeconds must be zero or more and shorter than expirySeconds");
  }
  return settings;
}
