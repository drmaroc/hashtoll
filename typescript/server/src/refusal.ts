/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The one refusal, as a problem detail (RFC 9457): the same as the Spring Boot starter's. Send it with status 400, or
 * your own error with the same code, and always the same one: never say why.
 */
export const REFUSAL = Object.freeze({
  type: "about:blank",
  title: "Bad Request",
  status: 400,
  detail: "The request could not be verified. Reload the page and try again.",
  code: "HASHTOLL_FAILED",
});

/** {@link REFUSAL} as the response to send. */
export function refusalResponse(): Response {
  return Response.json(REFUSAL, { status: REFUSAL.status, headers: { "Content-Type": "application/problem+json" } });
}
