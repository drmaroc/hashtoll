/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { resolve } from "node:path";
import { defineConfig } from "vite";

/** The test pages, built into dist/, which the test server serves. */
export default defineConfig({
  root: "pages",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    rollupOptions: {
      // "use client" marks the React package for Next.js; a plain Vite page has no use for it.
      onwarn(warning, warn) {
        if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning);
      },
      input: {
        plain: resolve(import.meta.dirname, "pages/plain.html"),
        react: resolve(import.meta.dirname, "pages/react.html"),
      },
    },
  },
});
