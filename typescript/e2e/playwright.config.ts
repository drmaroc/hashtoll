/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { defineConfig, devices } from "@playwright/test";

const SERVER = "../../java/e2e-server/target/hashtoll-e2e-server.jar";

/**
 * Runs every test against two servers: java/e2e-server (built with Maven first) and server.mjs, on Node. Each serves
 * the built pages and the hashtoll endpoints on one origin. The Angular page's files are in dist/angular/ and its prerendered page, whose path includes
 * the base href, in dist/angular/angular/: the second location serves that page at /angular/.
 */
export default defineConfig({
  testDir: "tests",
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure" },
  projects: [
    { name: "spring", use: { baseURL: "http://localhost:18080" } },
    { name: "node", use: { baseURL: "http://localhost:18081" } },
  ],
  webServer: [
    {
      command: `java -jar ${SERVER} --spring.web.resources.static-locations=file:dist/,file:dist/angular/`,
      url: "http://localhost:18080/hashtoll/challenge",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: "node server.mjs",
      url: "http://localhost:18081/hashtoll/challenge",
      reuseExistingServer: !process.env.CI,
    },
  ],
});
