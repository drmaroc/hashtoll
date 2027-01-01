/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildChallenge } from "../src/build-challenge.js";
import { canonicalParameters, deriveKey } from "../src/challenge.js";
import { fromHex, importHmacKey, toHex } from "../src/crypto.js";
import { InMemoryUsedAnswers, createHashtoll } from "../src/index.js";
import { resolveSettings } from "../src/settings.js";

const CASES = join(import.meta.dirname, "../../../protocol/test-cases");
const readCase = (name: string) => JSON.parse(readFileSync(join(CASES, name), "utf8"));
const answerCases = readdirSync(CASES).filter((name) => name.endsWith(".json") && name !== "issue.json");

describe("the shared protocol cases", () => {
  it("issue.json", async () => {
    const c = readCase("issue.json");
    const key = await importHmacKey(new TextEncoder().encode(c.key));
    const nonce = fromHex(c.nonce);
    const salt = fromHex(c.salt);

    const challenge = await buildChallenge(key, resolveSettings(c.settings), c.now, nonce, salt, c.counter);

    expect(canonicalParameters(challenge.parameters)).toBe(c.expectedCanonicalJson);
    expect(JSON.stringify(challenge)).toBe(JSON.stringify(c.expected));
    expect(toHex(await deriveKey(nonce, salt, c.counter, c.settings.cost))).toBe(c.expectedDerivedKey);
  });

  it("are all here", () => {
    expect(answerCases.length).toBeGreaterThan(20);
  });

  it.each(answerCases)("%s", async (file) => {
    const c = readCase(file);
    const now = () => c.now * 1000;
    const usedAnswers = new InMemoryUsedAnswers({ now });
    for (const signature of c.used) usedAnswers.markUsed(signature, Number.MAX_SAFE_INTEGER);
    const hashtoll = createHashtoll({ key: c.key, usedAnswers, settings: { minimumSeconds: c.minimumSeconds }, now });

    const { accepted } = await hashtoll.check(c.answer);

    expect(accepted ? "accepted" : "refused", c.description).toBe(c.expected);
  });
});
