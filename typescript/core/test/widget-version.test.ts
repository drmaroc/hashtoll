/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WIDGET_VERSION } from "../src/index.js";

const ROOT = join(import.meta.dirname, "../../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

// A new widget version is adopted with the protocol page and the other places that name it, never alone.
describe("the widget's version", () => {
  it("is the one the package depends on", () => {
    expect(JSON.parse(read("typescript/core/package.json")).dependencies.altcha).toBe(WIDGET_VERSION);
  });

  it.each(["protocol/README.md", "typescript/core/README.md", "ACCESSIBILITY.md"])("is the one %s names", (page) => {
    const named = [...read(page).matchAll(/\[ALTCHA\]\(https:\/\/altcha\.org\)\s+widget\D{0,30}?(\d+\.\d+\.\d+)/g)];
    expect(named.map((match) => match[1])).toEqual([WIDGET_VERSION]);
  });
});
