/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from "vitest";
import { InMemoryUsedAnswers } from "../src/index.js";

describe("InMemoryUsedAnswers", () => {
  it("marks a challenge once", () => {
    const used = new InMemoryUsedAnswers({ now: () => 0 });

    expect(used.markUsed("a", 100)).toBe(true);
    expect(used.markUsed("a", 100)).toBe(false);
    expect(used.markUsed("b", 100)).toBe(true);
  });

  it("keeps a mark through the last second it must be kept, then forgets it", () => {
    let seconds = 0;
    const used = new InMemoryUsedAnswers({ now: () => seconds * 1000 });
    used.markUsed("a", 100);

    seconds = 100;
    expect(used.markUsed("a", 100)).toBe(false);
    seconds = 200;
    used.markUsed("b", 300);
    expect(used.size).toBe(1);
  });

  it("refuses when full, and makes room as soon as a mark is no longer needed", () => {
    let seconds = 0;
    const used = new InMemoryUsedAnswers({ maxSize: 2, now: () => seconds * 1000 });
    used.markUsed("a", 10);
    used.markUsed("b", 100);

    expect(used.markUsed("c", 100)).toBe(false);
    seconds = 11;
    expect(used.markUsed("c", 100)).toBe(true);
    expect(used.markUsed("d", 100)).toBe(false);
    expect(used.markUsed("b", 100)).toBe(false);
  });

  it.each([0, -1, 1.5, Number.NaN])("refuses a bound of %s", (maxSize) => {
    expect(() => new InMemoryUsedAnswers({ maxSize })).toThrow(RangeError);
  });
});
