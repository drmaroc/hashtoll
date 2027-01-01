/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

// A server's own code, compiled against the built package without the DOM library: the build fails when a browser type
// gets into the public types.

import { InMemoryUsedAnswers, createHashtoll, refusalResponse, type Challenge } from "@drmaroc/hashtoll-server";

const hashtoll = createHashtoll({
  key: process.env["HASHTOLL_KEY"] ?? "",
  usedAnswers: new InMemoryUsedAnswers(),
  onStoreError: async (error) => console.error(error),
});

export const issue = (): Promise<Challenge> => hashtoll.issue();
export const accepted = async (answer: unknown): Promise<boolean> => (await hashtoll.check(answer)).accepted;

export async function signUp(request: Request): Promise<Response> {
  const { accepted } = await hashtoll.checkRequest(request);
  return accepted ? new Response(null, { status: 201 }) : refusalResponse();
}
