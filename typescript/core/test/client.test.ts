/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { HashtollError, appendAnswer, fetchChallenge, widgetConfiguration, withAnswer } from "../src/index.js";

const CHALLENGE = JSON.parse(
  readFileSync(join(import.meta.dirname, "../../../protocol/test-cases/issue.json"), "utf8"),
).expected;

const respond = (body: string, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(body, { status, headers: { "Content-Type": "application/json" } }));

describe("fetchChallenge", () => {
  it("fetches the challenge, bypassing caches", async () => {
    const fetch = respond(JSON.stringify(CHALLENGE));

    expect(await fetchChallenge("/hashtoll/challenge", { fetch })).toEqual(CHALLENGE);
    expect(fetch).toHaveBeenCalledWith("/hashtoll/challenge", expect.objectContaining({
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    }));
  });

  it.each([
    ["an error status", respond("{}", 503)],
    ["a body that is not JSON", respond("<html>")],
    ["a body that is not a challenge", respond(JSON.stringify({ ...CHALLENGE, signature: "x" }))],
    ["a failed request", vi.fn<typeof fetch>(async () => { throw new TypeError("offline"); })],
  ])("throws a HashtollError on %s", async (_, fetch) => {
    await expect(fetchChallenge("/hashtoll/challenge", { fetch })).rejects.toBeInstanceOf(HashtollError);
  });

  it("lets an abort through as it is", async () => {
    const controller = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>(async () => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    });

    await expect(fetchChallenge("/c", { fetch, signal: controller.signal })).rejects.toHaveProperty("name", "AbortError");
  });
});

describe("withAnswer", () => {
  it("adds the header and keeps the request's own, without changing it", () => {
    const init: RequestInit = { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" };
    const sent = withAnswer(init, "answer");

    const headers = new Headers(sent.headers);
    expect(headers.get("Hashtoll")).toBe("answer");
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(sent.body).toBe("{}");
    expect(new Headers(init.headers).has("Hashtoll")).toBe(false);
  });

  it("uses the header the server reads", () => {
    expect(new Headers(withAnswer({}, "answer", "X-Proof").headers).get("X-Proof")).toBe("answer");
  });
});

describe("appendAnswer", () => {
  it("sets the field, once, in form data", () => {
    const form = new FormData();
    form.set("hashtoll", "old");

    expect(appendAnswer(form, "answer").getAll("hashtoll")).toEqual(["answer"]);
  });

  it("sets the field the server reads in URL-encoded data", () => {
    expect(appendAnswer(new URLSearchParams("name=x"), "answer", "proof").toString()).toBe("name=x&proof=answer");
  });
});

describe("widgetConfiguration", () => {
  it("points the widget at the server, with the server's defaults", () => {
    expect(widgetConfiguration({ challengeUrl: "/hashtoll/challenge" })).toEqual({
      challenge: "/hashtoll/challenge",
      name: "hashtoll",
      auto: "onfocus",
      minDuration: 4000,
      credentials: "same-origin",
      humanInteractionSignature: false,
      serverVerificationFields: false,
      verifyUrl: null,
    });
  });

  it("takes the page's choices", () => {
    expect(widgetConfiguration({
      challengeUrl: "/c",
      field: "proof",
      start: "onsubmit",
      minimumTime: 5000,
      language: "fr",
      credentials: "include",
    })).toMatchObject({ name: "proof", auto: "onsubmit", minDuration: 5000, language: "fr", credentials: "include" });
  });
});
