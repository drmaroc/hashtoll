/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

// The browser tests' server on Node: the same endpoints, pages and settings as java/e2e-server, with
// @drmaroc/hashtoll-server. Run from typescript/e2e, after the build: node server.mjs

import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { InMemoryUsedAnswers, createHashtoll, refusalResponse } from "@drmaroc/hashtoll-server";

const PORT = 18081;

/** Where the pages are, in order: see playwright.config.ts for the second. */
const PAGES = ["dist", "dist/angular"].map((directory) => resolve(import.meta.dirname, directory));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };

const hashtoll = createHashtoll({
  // Published test key, as in protocol/test-cases: never use it outside tests.
  key: "hashtoll-test-key-published-never-use-outside-tests",
  usedAnswers: new InMemoryUsedAnswers(),
  settings: { cost: 1_000, counterMin: 200, counterMax: 400, expirySeconds: 8, minimumSeconds: 1 },
});

/** @param {Request} request */
async function handle(request) {
  const { pathname } = new URL(request.url);
  if (request.method === "GET" && pathname === "/hashtoll/challenge") return hashtoll.challengeResponse();
  if (request.method === "POST" && pathname === "/sign-up") {
    const { accepted } = await hashtoll.checkRequest(request);
    if (!accepted) return refusalResponse();
    // The body is still there for the application.
    return (await request.formData()).has("email") ? new Response("accepted") : new Response(null, { status: 422 });
  }
  return page(pathname);
}

/** @param {string} pathname */
async function page(pathname) {
  for (const directory of PAGES) {
    const file = join(directory, decodeURIComponent(pathname));
    if (!file.startsWith(directory + sep)) continue;
    try {
      const headers = { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store" };
      return new Response(await readFile(file), { headers });
    } catch {
      // Not in this directory.
    }
  }
  return new Response(null, { status: 404 });
}

createServer(async (incoming, outgoing) => {
  try {
    const hasBody = incoming.method !== "GET" && incoming.method !== "HEAD";
    const response = await handle(
      new Request(`http://localhost:${PORT}${incoming.url}`, {
        method: incoming.method,
        headers: new Headers(Object.entries(incoming.headers).map(([name, value]) => [name, String(value)])),
        ...(hasBody && { body: Readable.toWeb(incoming), duplex: "half" }),
      }),
    );
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500).end();
  }
}).listen(PORT, "localhost");
