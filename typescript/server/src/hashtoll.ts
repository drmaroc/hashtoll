/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { readAnswer } from "./answer.js";
import { buildChallenge } from "./build-challenge.js";
import { ALGORITHM, KEY_LENGTH, canonicalParameters, deriveKey, keyPrefixOf, type Challenge } from "./challenge.js";
import { constantTimeEqual, fromHex, importHmacKey, randomInteger, toHex, verifyHmac } from "./crypto.js";
import { answerIn } from "./request.js";
import { resolveSettings, type Settings } from "./settings.js";
import type { UsedAnswers } from "./used-answers.js";

/** The shortest key accepted, in UTF-8 bytes. */
export const MIN_KEY_BYTES = 32;

/** How long past its expiry a used challenge is remembered: the protocol's one minute. */
const KEEP_AFTER_EXPIRY_SECONDS = 60;

const RANDOM_BYTES = 16;

/** The largest `maxBodyBytes` accepted, 1 GB: a body is read into memory. */
const MAX_BODY_BYTES_LIMIT = 2 ** 30;

/** Options of {@link createHashtoll}. */
export interface HashtollOptions {
  /**
   * The server's secret, at least {@link MIN_KEY_BYTES} bytes: a random value, for example 32 random bytes in base64,
   * read from the environment or a secret store. Whoever holds it can sign challenges that need no work. Every instance
   * of the application needs the same one.
   */
  readonly key: string;
  /**
   * The key being retired, while the key is changed: challenges it signed are still accepted. Remove it one expiry
   * after the switch.
   */
  readonly previousKey?: string | undefined;
  /**
   * Where used challenges are remembered, shared by every instance that checks answers. It has no default, because the
   * right one depends on how the application runs: see {@link UsedAnswers}.
   */
  readonly usedAnswers: UsedAnswers;
  /** What differs from the protocol's defaults. */
  readonly settings?: Partial<Settings> | undefined;
  /**
   * Called with the error when `usedAnswers` fails. The answer is refused like any other, so without this a broken
   * store looks like a wave of bad answers: log or count it here. It is not awaited, and its own failure, thrown or
   * rejected, is ignored.
   */
  readonly onStoreError?: ((error: unknown) => void | Promise<void>) | undefined;
  /** The request header that may carry the answer. Default: `Hashtoll`. */
  readonly header?: string | undefined;
  /** The form field, or top-level member of a JSON body, that may carry the answer. Default: `hashtoll`. */
  readonly field?: string | undefined;
  /**
   * The largest body `checkRequest` reads to find the answer when no header carries it, in bytes. A larger one is
   * refused. Default: 65 536 (64 KB).
   */
  readonly maxBodyBytes?: number | undefined;
  /** The current time in milliseconds, `Date.now` unless a test gives another. */
  readonly now?: (() => number) | undefined;
}

/**
 * The result of a check. It is an object, not a boolean, so that code that forgets to `await` the check refuses every
 * answer (a promise has no `accepted`) instead of accepting every one (a promise is truthy).
 */
export interface CheckResult {
  /**
   * Whether the answer was accepted. A refusal never says which check failed: the protocol has one refusal, so that a
   * client learns nothing it could use to adjust.
   */
  readonly accepted: boolean;
}

/** Issues challenges and checks answers with one key. Made by {@link createHashtoll}. */
export interface HashtollServer {
  /**
   * Issues a new challenge, to send to the client as JSON with `Cache-Control: no-store`.
   *
   * It stores nothing and costs one key derivation, a few milliseconds with the defaults. The endpoint is usually
   * public, so limit how often one client may call it.
   */
  issue(): Promise<Challenge>;
  /**
   * Checks the answer a client sent, and marks its challenge used when every check passes. Call it before doing any of
   * the request's work.
   *
   * It never rejects because of what the client sent, nor because the store failed: both are refusals.
   *
   * @param answer - the answer field as received; anything but a string is refused
   */
  check(answer: unknown): Promise<CheckResult>;
  /** Issues a new challenge as the response to send: JSON, never cached. */
  challengeResponse(): Promise<Response>;
  /**
   * Finds the answer in a request and checks it, as {@link HashtollServer.check} does.
   *
   * It looks in the header; without one, in a form's field or a JSON body's top-level member. A body is read up to
   * `maxBodyBytes`, from a copy: the application can still read the request's own. For larger bodies, a form with files
   * for example, have the client send the answer in the header.
   *
   * @throws TypeError when there is no header and the request's body was read before: call this first
   */
  checkRequest(request: Request): Promise<CheckResult>;
}

/**
 * Makes the server side of hashtoll.
 *
 * ```ts
 * const hashtoll = createHashtoll({ key: process.env.HASHTOLL_KEY!, usedAnswers: new InMemoryUsedAnswers() });
 *
 * // GET /hashtoll/challenge
 * return hashtoll.challengeResponse();
 *
 * // POST /sign-up
 * const { accepted } = await hashtoll.checkRequest(request);
 * if (!accepted) return refusalResponse();
 * ```
 *
 * @throws TypeError when a key is missing or too short (the message never contains it), or the store is missing
 * @throws RangeError when a setting is outside its limits
 */
export function createHashtoll(options: HashtollOptions): HashtollServer {
  const { key, previousKey, usedAnswers, onStoreError, now = Date.now } = options;
  const { header = "Hashtoll", field = "hashtoll", maxBodyBytes = 65_536 } = options;
  const secrets = [secretBytes(key, "key")];
  if (previousKey !== undefined) secrets.push(secretBytes(previousKey, "previousKey"));
  if (typeof usedAnswers?.markUsed !== "function") throw new TypeError("usedAnswers is required");
  const settings = resolveSettings(options.settings);
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1 || maxBodyBytes > MAX_BODY_BYTES_LIMIT) {
    throw new RangeError(`maxBodyBytes must be from 1 to ${MAX_BODY_BYTES_LIMIT}`);
  }

  // Imported on first use: some runtimes allow no asynchronous work while a module loads.
  let imported: Promise<CryptoKey[]> | undefined;
  const hmacKeys = () => (imported ??= Promise.all(secrets.map(importHmacKey)));
  const nowInSeconds = () => Math.floor(now() / 1000);

  /** Hands a store's error to the application. Nothing that goes wrong there may change or delay the refusal. */
  function report(error: unknown): void {
    void (async () => onStoreError?.(error))().catch(() => {});
  }

  async function issue(): Promise<Challenge> {
    const [current] = await hmacKeys();
    const nonce = crypto.getRandomValues(new Uint8Array(RANDOM_BYTES));
    const salt = crypto.getRandomValues(new Uint8Array(RANDOM_BYTES));
    const counter = randomInteger(settings.counterMin, settings.counterMax);
    return buildChallenge(current!, settings, nowInSeconds(), nonce, salt, counter);
  }

  /** The protocol's checks, in its order; each runs only if those before it passed. */
  async function passes(field: unknown): Promise<boolean> {
    // 1. Shape.
    const answer = readAnswer(field);
    if (answer === null) return false;
    const { parameters, signature } = answer.challenge;

    // 2. Algorithm.
    if (parameters.algorithm !== ALGORITHM || parameters.keyLength !== KEY_LENGTH) return false;

    // 3. Signature, before the costly derivation. Every key is tried, so the time taken does not tell which matched.
    const canonical = canonicalParameters(parameters);
    const signed = await Promise.all((await hmacKeys()).map((k) => verifyHmac(k, signature, canonical)));
    if (!signed.includes(true)) return false;

    // 4. Expiry, and 5. minimum time.
    const time = nowInSeconds();
    if (time > parameters.expiresAt) return false;
    if (time - parameters.data.issuedAt < settings.minimumSeconds) return false;

    // 6. Work.
    const { nonce, salt, cost, keyPrefix } = parameters;
    const derivedKey = await deriveKey(fromHex(nonce), fromHex(salt), answer.counter, cost);
    const keyMatches = constantTimeEqual(toHex(derivedKey), answer.derivedKey);
    const prefixMatches = constantTimeEqual(keyPrefixOf(derivedKey), keyPrefix);
    if (!keyMatches || !prefixMatches) return false;

    // 7. Reuse. Only `true` counts, whatever else a store written in JavaScript may return.
    try {
      return (await usedAnswers.markUsed(signature, parameters.expiresAt + KEEP_AFTER_EXPIRY_SECONDS)) === true;
    } catch (error) {
      report(error);
      return false;
    }
  }

  const check = async (answer: unknown): Promise<CheckResult> => ({ accepted: await passes(answer) });

  return {
    issue,
    check,
    challengeResponse: async () => Response.json(await issue(), { headers: { "Cache-Control": "no-store" } }),
    checkRequest: async (request) => check(await answerIn(request, header, field, maxBodyBytes)),
  };
}

function secretBytes(secret: unknown, name: string): Uint8Array<ArrayBuffer> {
  const bytes = new TextEncoder().encode(typeof secret === "string" ? secret : "");
  if (bytes.length < MIN_KEY_BYTES) throw new TypeError(`${name} must be a string of at least ${MIN_KEY_BYTES} bytes`);
  return bytes;
}
