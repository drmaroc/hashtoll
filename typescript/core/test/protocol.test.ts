/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { encodeAnswer, isChallenge, solveChallenge, type Challenge, type Solution } from "../src/index.js";

const CASES = join(import.meta.dirname, "../../../protocol/test-cases");

const readCase = (name: string) => JSON.parse(readFileSync(join(CASES, name), "utf8"));

/** Decodes an answer the way a server reads it. */
const decode = (answer: string): { challenge: unknown; solution: Solution } =>
  JSON.parse(Buffer.from(answer, "base64").toString("utf8"));

describe("the shared protocol cases", () => {
  const issue = readCase("issue.json");
  const valid = readCase("valid.json");

  it("solve to the expected counter and derived key", async () => {
    const solution = await solveChallenge(issue.expected);

    expect(solution).toMatchObject({ counter: issue.counter, derivedKey: issue.expectedDerivedKey });
    expect(solution?.time).toBeGreaterThan(0);
  }, 120_000);

  it("encode the answer byte for byte as the protocol says", () => {
    const { challenge, solution } = decode(valid.answer);

    expect(isChallenge(challenge)).toBe(true);
    expect(encodeAnswer(challenge as Challenge, solution)).toBe(valid.answer);
  });

  it("encode an answer without a time", () => {
    const { challenge } = decode(valid.answer);
    const answer = encodeAnswer(challenge as Challenge, { counter: 7321, derivedKey: issue.expectedDerivedKey });

    expect(decode(answer).solution).toEqual({ counter: 7321, derivedKey: issue.expectedDerivedKey });
  });

  it("recognize as solvable only the challenges a server would accept", () => {
    expect(isChallenge(issue.expected)).toBe(true);

    for (const file of readdirSync(CASES).filter((name) => name.endsWith(".json") && name !== "issue.json")) {
      const testCase = readCase(file);
      let challenge: unknown;
      try {
        challenge = decode(testCase.answer).challenge;
      } catch {
        continue; // not base64 or not JSON: nothing to solve
      }
      if (["unknown-algorithm.json", "unknown-parameter.json", "missing-issued-at.json", "missing-signature.json"]
        .includes(file)) {
        expect(isChallenge(challenge), file).toBe(false);
      }
    }
  });
});

describe("solveChallenge", () => {
  const issue = readCase("issue.json");

  it("gives up after the last counter allowed", async () => {
    expect(await solveChallenge(issue.expected, { maxCounter: 10 })).toBeNull();
  });

  it("stops when aborted", async () => {
    const controller = new AbortController();
    controller.abort(new Error("left the page"));

    await expect(solveChallenge(issue.expected, { signal: controller.signal })).rejects.toThrow("left the page");
  });
});

describe("isChallenge", () => {
  const challenge = readCase("issue.json").expected;
  const withParameters = (change: Record<string, unknown>) => ({
    ...challenge,
    parameters: { ...challenge.parameters, ...change },
  });

  it.each([
    ["another algorithm", withParameters({ algorithm: "SHA-256" })],
    ["another key length", withParameters({ keyLength: 64 })],
    ["a cost that is not a positive integer", withParameters({ cost: 0 })],
    ["an uppercase nonce", withParameters({ nonce: challenge.parameters.nonce.toUpperCase() })],
    ["a short salt", withParameters({ salt: "00" })],
    ["a member the protocol does not define", withParameters({ memoryCost: 1 })],
    ["no signature", { parameters: challenge.parameters }],
    ["an array", [challenge]],
    ["null", null],
  ])("refuses %s", (_, value) => {
    expect(isChallenge(value)).toBe(false);
  });
});
