/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Finds the answer a request carries: in the header; else, for a form, in its field; else, for a JSON body, in its
 * top-level member.
 *
 * @returns the answer as received, or `null` when there is none, or the body is larger than `maxBodyBytes` or not what
 *   its type says
 */
export async function answerIn(
  request: Request,
  header: string,
  field: string,
  maxBodyBytes: number,
): Promise<unknown> {
  const answer = request.headers.get(header);
  if (answer !== null) return answer;

  const contentType = request.headers.get("content-type") ?? "";
  const mediaType = contentType.split(";", 1)[0]!.trim().toLowerCase();
  const isForm = mediaType === "application/x-www-form-urlencoded" || mediaType === "multipart/form-data";
  const isJson = mediaType === "application/json" || /^application\/[^/]+\+json$/.test(mediaType);
  if (!isForm && !isJson) return null;

  const copy = request.clone(); // throws when the body was read before: the application's mistake, not the client's
  try {
    const body = await readAtMost(copy, maxBodyBytes);
    if (body === null) return null;
    if (isForm) return (await new Response(body, { headers: { "Content-Type": contentType } }).formData()).get(field);
    const json: unknown = JSON.parse(new TextDecoder().decode(body));
    return typeof json === "object" && json !== null && Object.hasOwn(json, field)
      ? (json as Record<string, unknown>)[field]
      : null;
  } catch {
    return null; // not a form or JSON after all, or the client went away
  }
}

/** Reads a request's whole body, or gives `null` as soon as it is known to be larger than `limit` bytes. */
async function readAtMost(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length")) > limit) return null;
  if (request.body === null) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      // Not awaited: the copy's cancellation settles only once the request's own body is read or cancelled too.
      reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}
