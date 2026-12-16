/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { defineConfig, devices } from "@playwright/test";

const SERVER = "../../java/e2e-server/target/hashtoll-e2e-server.jar";

/**
 * Runs the test server (java/e2e-server, built with Maven first), which serves the built pages and the starter's
 * endpoints on one origin. The Angular page's files are in dist/angular/ and its prerendered page, whose path includes
 * the base href, in dist/angular/angular/: the second location serves that page at /angular/.
 */
export default defineConfig({
  testDir: "tests",
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:18080", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `java -jar ${SERVER} --spring.web.resources.static-locations=file:dist/,file:dist/angular/`,
    url: "http://localhost:18080/hashtoll/challenge",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
