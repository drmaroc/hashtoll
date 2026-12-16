/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { ANSWER_FIELD, ANSWER_HEADER, isChallenge, type Challenge } from "./protocol.js";

/**
 * A challenge could not be fetched: the request failed, the server answered with an error status, or its response is
 * not a challenge this client can solve. The message says which, never what the response held.
 */
export class HashtollError extends Error {
  override readonly name = "HashtollError";
}

/** Options of {@link fetchChallenge}. */
export interface FetchChallengeOptions {
  /** Stops the request. */
  readonly signal?: AbortSignal;
  /** Whether to send cookies; `"same-origin"` by default. */
  readonly credentials?: RequestCredentials;
  /** The `fetch` to use; the global one by default. */
  readonly fetch?: typeof fetch;
}

/**
 * Fetches a challenge from the server's challenge endpoint, never from a cache.
 *
 * @param url - the challenge endpoint, `/hashtoll/challenge` with the Spring Boot starter's defaults
 * @param options - an abort signal, credentials and a `fetch` of the application's own
 * @returns the challenge
 * @throws {@link HashtollError} when the request fails or the response is not a challenge
 */
export async function fetchChallenge(url: string | URL, options: FetchChallengeOptions = {}): Promise<Challenge> {
  const { signal, credentials = "same-origin", fetch: doFetch = globalThis.fetch } = options;
  let response: Response;
  try {
    response = await doFetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      credentials,
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new HashtollError("The challenge request failed.", { cause: error });
  }
  if (!response.ok) {
    throw new HashtollError(`The challenge request was answered with status ${response.status}.`);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    throw new HashtollError("The challenge response is not JSON.", { cause: error });
  }
  if (!isChallenge(body)) {
    throw new HashtollError("The challenge response is not a challenge this client can solve.");
  }
  return body;
}

/**
 * Adds the answer to a `fetch` request, in a header: for JSON bodies or any request whose body the application builds
 * itself. The request passed in is not changed.
 *
 * @example
 * ```ts
 * await fetch("/sign-up", withAnswer({ method: "POST", body: JSON.stringify(form) }, answer));
 * ```
 *
 * @param init - the request's options
 * @param answer - the answer, as the widget or {@link encodeAnswer} gives it
 * @param header - the header's name; {@link ANSWER_HEADER} by default, as the server's `hashtoll.header`
 * @returns new options with the header set, the other headers kept
 */
export function withAnswer(init: RequestInit, answer: string, header: string = ANSWER_HEADER): RequestInit {
  const headers = new Headers(init.headers);
  headers.set(header, answer);
  return { ...init, headers };
}

/**
 * Sets the answer in a form's data, in a field: for a form sent as `multipart/form-data` or, through
 * `URLSearchParams`, `application/x-www-form-urlencoded`. A previous answer in the same field is replaced.
 *
 * @param form - the form's data, changed in place
 * @param answer - the answer, as the widget or {@link encodeAnswer} gives it
 * @param field - the field's name; {@link ANSWER_FIELD} by default, as the server's `hashtoll.field`
 * @returns `form`, for chaining
 */
export function appendAnswer<T extends FormData | URLSearchParams>(
  form: T,
  answer: string,
  field: string = ANSWER_FIELD,
): T {
  form.set(field, answer);
  return form;
}
