/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it, vi } from "vitest";
// The browser package's own code solves the challenges here, so the two sides are checked against each other.
import { encodeAnswer, isChallenge } from "../../core/src/protocol.js";
import { solveChallenge } from "../../core/src/solve.js";
import { InMemoryUsedAnswers, createHashtoll, type Challenge, type HashtollOptions } from "../src/index.js";

const KEY = "a-key-for-these-tests-only-0123456789";
const OTHER_KEY = "another-key-for-these-tests-only-0123456789";
const START = 1_767_225_600_000;
const CHEAP = { cost: 10, counterMin: 0, counterMax: 50 };
const ACCEPTED = { accepted: true };
const REFUSED = { accepted: false };

const server = (options: Partial<HashtollOptions> = {}) =>
  createHashtoll({ key: KEY, usedAnswers: new InMemoryUsedAnswers(), settings: CHEAP, now: () => START, ...options });

const after = (seconds: number) => () => START + seconds * 1000;

const solve = async (challenge: Challenge) => encodeAnswer(challenge, (await solveChallenge(challenge))!);

/** Changes the JSON text inside an answer. */
const edit = (answer: string, change: (json: string) => string) =>
  Buffer.from(change(Buffer.from(answer, "base64").toString("utf8")), "utf8").toString("base64");

describe("issue", () => {
  it("gives a challenge the browser package solves, whose answer is accepted once", async () => {
    let now = START;
    const hashtoll = server({ now: () => now });
    const challenge = await hashtoll.issue();
    expect(isChallenge(challenge)).toBe(true);
    const answer = await solve(challenge);
    now += 5_000;

    expect(await hashtoll.check(answer)).toEqual(ACCEPTED);
    expect(await hashtoll.check(answer)).toEqual(REFUSED);
  });

  it("uses the protocol's defaults", async () => {
    const { parameters } = await server({ settings: undefined }).issue();

    expect(parameters).toMatchObject({ cost: 5_000, data: { issuedAt: START / 1000 }, expiresAt: START / 1000 + 600 });
  });

  it("draws the counter from the whole range, bounds included", async () => {
    const hashtoll = server({ settings: { cost: 1, counterMin: 7, counterMax: 9 } });
    const counters = new Set<number>();
    for (let i = 0; i < 200; i++) counters.add((await solveChallenge(await hashtoll.issue()))!.counter);

    expect([...counters].sort()).toEqual([7, 8, 9]);
  });

  it("draws a new nonce and salt each time", async () => {
    const hashtoll = server();
    const [a, b] = await Promise.all([hashtoll.issue(), hashtoll.issue()]);

    expect(a.parameters.nonce).not.toBe(b.parameters.nonce);
    expect(a.parameters.salt).not.toBe(b.parameters.salt);
  });
});

describe("check", () => {
  it("accepts one of many simultaneous checks of the same answer", async () => {
    const answer = await solve(await server().issue());
    const hashtoll = server({ now: after(5) });

    const results = await Promise.all(Array.from({ length: 20 }, () => hashtoll.check(answer)));

    expect(results.filter((result) => result.accepted)).toHaveLength(1);
  });

  it("does not mark a challenge used when another check fails", async () => {
    const usedAnswers = new InMemoryUsedAnswers();
    const answer = await solve(await server().issue());

    expect(await server({ usedAnswers, now: after(1) }).check(answer)).toEqual(REFUSED);
    expect(usedAnswers.size).toBe(0);
    expect(await server({ usedAnswers, now: after(5) }).check(answer)).toEqual(ACCEPTED);
  });

  it("asks the store to keep the mark one minute past the expiry", async () => {
    const markUsed = vi.fn(() => true);
    const challenge = await server().issue();
    await server({ usedAnswers: { markUsed }, now: after(5) }).check(await solve(challenge));

    expect(markUsed).toHaveBeenCalledExactlyOnceWith(challenge.signature, challenge.parameters.expiresAt + 60);
  });

  it("accepts challenges signed with the previous key only while it is given", async () => {
    const answer = await solve(await server({ key: OTHER_KEY }).issue());

    expect(await server({ now: after(5) }).check(answer)).toEqual(REFUSED);
    expect(await server({ previousKey: OTHER_KEY, now: after(5) }).check(answer)).toEqual(ACCEPTED);
  });

  it("signs with the current key, not the previous one", async () => {
    const answer = await solve(await server({ previousKey: OTHER_KEY }).issue());

    expect(await server({ now: after(5) }).check(answer)).toEqual(ACCEPTED);
  });

  it("refuses when the store fails, and reports the error", async () => {
    const answer = await solve(await server().issue());
    const failure = new Error("store down");
    const rejects = () => Promise.reject(failure);
    const throws = () => {
      throw failure;
    };

    for (const markUsed of [rejects, throws]) {
      const onStoreError = vi.fn();
      expect(await server({ usedAnswers: { markUsed }, onStoreError, now: after(5) }).check(answer)).toEqual(REFUSED);
      expect(onStoreError).toHaveBeenCalledExactlyOnceWith(failure);
      expect(await server({ usedAnswers: { markUsed }, now: after(5) }).check(answer)).toEqual(REFUSED);
    }
  });

  it("still refuses when reporting the store's error fails too", async () => {
    const answer = await solve(await server().issue());
    const usedAnswers = { markUsed: () => Promise.reject(new Error("store down")) };
    const rejects = () => Promise.reject(new Error("monitoring down"));
    const throws = () => {
      throw new Error("monitoring down");
    };

    // An unhandled rejection would fail the test run, as it would end a Node process.
    for (const onStoreError of [rejects, throws]) {
      expect(await server({ usedAnswers, onStoreError, now: after(5) }).check(answer)).toEqual(REFUSED);
    }
  });

  it("takes nothing but true from a store as a mark", async () => {
    const answer = await solve(await server().issue());
    const markUsed = (() => "OK") as unknown as () => boolean;

    expect(await server({ usedAnswers: { markUsed }, now: after(5) }).check(answer)).toEqual(REFUSED);
  });

  it.each([undefined, null, 42, {}, [], "", "====", "a", "QUJD\n", "A".repeat(4_100)])("refuses %j", async (field) => {
    expect(await server().check(field)).toEqual(REFUSED);
  });

  it("refuses invalid UTF-8 and deep nesting", async () => {
    const invalid = Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d]).toString("base64");
    const deep = Buffer.from('{"a":'.repeat(500)).toString("base64");

    expect(await server().check(invalid)).toEqual(REFUSED);
    expect(await server().check(deep)).toEqual(REFUSED);
  });

  describe("reads the answer's JSON strictly", () => {
    const check = async (change: (json: string) => string) => {
      const answer = await solve(await server().issue());
      const edited = edit(answer, change);
      return server({ now: after(5) }).check(edited);
    };

    it.each<[string, (json: string) => string]>([
      ["as it is", (json) => json],
      ["whitespace", (json) => ` ${json.replaceAll(",", " ,\n\t")}\r\n`],
      ["an escaped name", (json) => json.replace('"counter"', '"\\u0063ounter"')],
      ["an escaped slash", (json) => json.replace("PBKDF2/SHA", "PBKDF2\\/SHA")],
    ])("accepts %s", async (_, change) => {
      expect(await check(change)).toEqual(ACCEPTED);
    });

    it.each<[string, (json: string) => string]>([
      ["a byte order mark", (json) => `\uFEFF${json}`],
      ["text after the object", (json) => `${json}x`],
      ["a second object", (json) => `${json}{}`],
      ["a missing brace", (json) => json.slice(0, -1)],
      ["a trailing comma", (json) => json.replace(/}$/, ",}")],
      ["a leading zero", (json) => json.replace('"counter":', '"counter":0')],
      ["a counter in a string", (json) => json.replace(/"counter":(\d+)/, '"counter":"$1"')],
      ["a null time", (json) => json.replace(/"time":[^,}]+/, '"time":null')],
      ["a __proto__ member", (json) => json.replace(/"time":[^,}]+/, '"__proto__":1')],
      ["a name twice, once escaped", (json) => json.replace('"counter":', '"\\u0063ounter":0,"counter":')],
    ])("refuses %s", async (_, change) => {
      expect(await check(change)).toEqual(REFUSED);
    });
  });
});

describe("createHashtoll", () => {
  it("refuses a missing or short key, without showing it", () => {
    for (const key of [undefined, "", "too-short"]) {
      expect(() => server({ key: key as string })).toThrow(/^key must be a string of at least 32 bytes$/);
    }
    expect(() => server({ previousKey: "too-short" })).toThrow(/^previousKey must be a string of at least 32 bytes$/);
  });

  it("counts the key in bytes, not characters", () => {
    expect(() => server({ key: "é".repeat(16) })).not.toThrow();
  });

  it("refuses a missing store", () => {
    expect(() => server({ usedAnswers: undefined as never })).toThrow("usedAnswers is required");
  });

  it.each([
    { cost: 0 },
    { cost: 1.5 },
    { cost: Number.NaN },
    { counterMin: -1 },
    { counterMin: 10, counterMax: 9 },
    { counterMax: 2 ** 32 },
    { expirySeconds: 0, minimumSeconds: 0 },
    { minimumSeconds: -1 },
    { expirySeconds: 10, minimumSeconds: 10 },
  ])("refuses the settings %j", (settings) => {
    expect(() => server({ settings })).toThrow(RangeError);
  });
});
