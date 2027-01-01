/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { beforeAll, describe, expect, it } from "vitest";
import { encodeAnswer } from "../../core/src/protocol.js";
import { solveChallenge } from "../../core/src/solve.js";
import { InMemoryUsedAnswers, REFUSAL, createHashtoll, refusalResponse, type HashtollOptions } from "../src/index.js";

const START = 1_767_225_600_000;
const LIMIT = 2_000;
const server = (options: Partial<HashtollOptions> = {}) =>
  createHashtoll({
    key: "a-key-for-these-tests-only-0123456789",
    usedAnswers: new InMemoryUsedAnswers(),
    settings: { cost: 10, counterMin: 0, counterMax: 50 },
    maxBodyBytes: LIMIT,
    now: () => START + 5_000,
    ...options,
  });

let answer: string;
beforeAll(async () => {
  const challenge = await server({ now: () => START }).issue();
  answer = encodeAnswer(challenge, (await solveChallenge(challenge))!);
});

const post = (body: RequestInit["body"], headers: Record<string, string> = {}) =>
  new Request("http://localhost/sign-up", { method: "POST", body: body ?? null, headers, duplex: "half" } as RequestInit);
const json = (value: unknown, type = "application/json") => post(JSON.stringify(value), { "Content-Type": type });
const multipart = (fields: Record<string, string | Blob>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return post(form);
};
/** A body sent in pieces, with no declared length. */
const streamed = (pieces: string[], type: string, onCancel = () => {}) =>
  post(
    new ReadableStream({
      pull(controller) {
        const piece = pieces.shift();
        if (piece === undefined) controller.close();
        else controller.enqueue(new TextEncoder().encode(piece));
      },
      cancel: onCancel,
    }),
    { "Content-Type": type },
  );

const accepts = async (request: Request, options?: Partial<HashtollOptions>) =>
  (await server(options).checkRequest(request)).accepted;

describe("challengeResponse", () => {
  it("sends a challenge as JSON that is never cached", async () => {
    const response = await server().challengeResponse();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(Object.keys((await response.json()) as object)).toEqual(["parameters", "signature"]);
  });
});

describe("refusalResponse", () => {
  it("is the starter's problem detail", async () => {
    const response = refusalResponse();

    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    expect(await response.json()).toEqual(REFUSAL);
    expect(REFUSAL.code).toBe("HASHTOLL_FAILED");
  });
});

describe("checkRequest", () => {
  it("finds the answer in the header, a form or a JSON body", async () => {
    expect(await accepts(post(null, { Hashtoll: answer }))).toBe(true);
    expect(await accepts(post(new URLSearchParams({ email: "a", hashtoll: answer })))).toBe(true);
    expect(await accepts(multipart({ email: "a", hashtoll: answer }))).toBe(true);
    expect(await accepts(json({ email: "a", hashtoll: answer }))).toBe(true);
    expect(await accepts(json({ hashtoll: answer }, "Application/Merge-Patch+JSON; charset=utf-8"))).toBe(true);
    expect(await accepts(streamed(['{"hashtoll":"', answer, '"}'], "application/json"))).toBe(true);
  });

  it("takes other names for the header and the field", async () => {
    const names = { header: "X-Proof", field: "proof" };

    expect(await accepts(post(null, { "X-Proof": answer }), names)).toBe(true);
    expect(await accepts(json({ proof: answer }), names)).toBe(true);
    expect(await accepts(json({ hashtoll: answer }), names)).toBe(false);
  });

  it("leaves the whole body to the application, accepted or not", async () => {
    const form = new URLSearchParams({ email: "a@example.com", hashtoll: answer });
    const accepted = post(form);
    expect(await accepts(accepted)).toBe(true);
    expect((await accepted.formData()).get("email")).toBe("a@example.com");

    const refused = json({ email: "a@example.com" });
    expect(await accepts(refused)).toBe(false);
    expect(await refused.json()).toEqual({ email: "a@example.com" });

    const pieces = ["x".repeat(LIMIT), "y".repeat(LIMIT), "z"];
    const tooLarge = streamed([...pieces], "application/json");
    expect(await accepts(tooLarge)).toBe(false);
    expect(await tooLarge.text()).toBe(pieces.join(""));
  });

  it("does not read the body when the header carries an answer, even a wrong one", async () => {
    const request = post(new URLSearchParams({ hashtoll: answer }), { Hashtoll: "wrong" });

    expect(await accepts(request)).toBe(false);
  });

  it("refuses a body over the limit, and stops reading it", async () => {
    const padding = " ".repeat(LIMIT);
    expect(await accepts(post(`{"hashtoll":"${answer}"}${padding}`, { "Content-Type": "application/json" }))).toBe(false);

    let pulled = 0;
    const endless = new ReadableStream({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(1_000));
      },
    });
    expect(await accepts(post(endless, { "Content-Type": "application/json" }))).toBe(false);
    expect(pulled).toBeLessThan(10);
  });

  it("accepts a body of exactly the limit", async () => {
    const body = `{"hashtoll":"${answer}"}`.padEnd(LIMIT);

    expect(await accepts(post(body, { "Content-Type": "application/json" }))).toBe(true);
  });

  it.each<[string, () => Request]>([
    ["no body", () => new Request("http://localhost/", { method: "POST" })],
    ["an empty JSON body", () => post("", { "Content-Type": "application/json" })],
    ["another type", () => post(`{"hashtoll":"x"}`, { "Content-Type": "text/plain" })],
    ["broken JSON", () => post("{", { "Content-Type": "application/json" })],
    ["JSON null", () => json(null)],
    ["a JSON array", () => json(["hashtoll"])],
    ["a member that is not a string", () => json({ hashtoll: { accepted: true } })],
    ["a broken multipart form", () => post("x", { "Content-Type": "multipart/form-data; boundary=y" })],
    ["multipart without a boundary", () => post("x", { "Content-Type": "multipart/form-data" })],
    ["a file as the answer", () => multipart({ hashtoll: new Blob(["x"]) })],
  ])("refuses %s", async (_, request) => {
    expect(await accepts(request())).toBe(false);
  });

  it("refuses when the client goes away", async () => {
    const broken = new ReadableStream({ pull: (controller) => controller.error(new Error("gone")) });

    expect(await accepts(post(broken, { "Content-Type": "application/json" }))).toBe(false);
  });

  it("says so when the application read the body first", async () => {
    const request = json({ hashtoll: answer });
    await request.text();

    await expect(server().checkRequest(request)).rejects.toThrow(TypeError);
  });

  it.each([0, -1, 1.5, 2 ** 31])("refuses a limit of %s bytes", (maxBodyBytes) => {
    expect(() => server({ maxBodyBytes })).toThrow(RangeError);
  });
});
