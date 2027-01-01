/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Challenge } from "./challenge.js";
import { MAX_COST, MAX_COUNTER } from "./settings.js";

/**
 * Fields longer than this, in characters, are refused without being decoded: a real answer is under 1 000. The same as
 * in the Java core.
 */
export const MAX_FIELD_LENGTH = 4_096;

/** An answer that passed check 1: every value has the type, form and range the protocol gives. */
export interface Answer {
  readonly challenge: Challenge;
  readonly counter: number;
  readonly derivedKey: string;
}

/**
 * Decodes a field and checks its shape (check 1 of the protocol).
 *
 * @param field - the field as received, whatever its type
 * @returns the answer, or `null` when anything about the field is not the protocol's shape
 */
export function readAnswer(field: unknown): Answer | null {
  try {
    return toAnswer(readObject(decode(field)));
  } catch (error) {
    if (error instanceof Malformed) return null;
    throw error;
  }
}

/** Thrown inside this file only, for a field that is not an answer. */
class Malformed extends Error {}

// --- base64 and UTF-8 ------------------------------------------------------------------------------------------------

// Standard alphabet with padding. Checked here because atob also takes whitespace and missing padding.
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function decode(field: unknown): string {
  if (typeof field !== "string" || field.length > MAX_FIELD_LENGTH || field.length % 4 !== 0 || !BASE64.test(field)) {
    throw new Malformed();
  }
  const bytes = Uint8Array.from(atob(field), (character) => character.charCodeAt(0));
  try {
    // ignoreBOM keeps a byte order mark in the text, where the reader below refuses it, instead of dropping it.
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Malformed();
  }
}

// --- JSON ------------------------------------------------------------------------------------------------------------

// JSON.parse is too lenient for the protocol: of two members with the same name it keeps the last, and it reads 7.321e3
// as the integer 7321. This reader refuses the first and keeps numbers as they were written. It reads only what an
// answer is made of (objects, strings and numbers), so an array, a boolean or null is refused here already.

/** A number, as it was written. */
class NumberLiteral {
  constructor(readonly text: string) {}
}

type JsonObject = ReadonlyMap<string, JsonValue>;
type JsonValue = JsonObject | string | NumberLiteral;

/** Objects nest this deep in an answer: answer, challenge, parameters, data. */
const MAX_DEPTH = 4;

/** One token and the whitespace before it: punctuation, a string, or a number. */
const TOKEN =
  /[ \t\n\r]*([{}:,]|"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/y;

/** Reads a text that is exactly one JSON object, with optional whitespace around it. */
function readObject(text: string): JsonObject {
  let position = 0;

  function next(): string {
    TOKEN.lastIndex = position;
    const token = TOKEN.exec(text)?.[1];
    if (token === undefined) throw new Malformed();
    position = TOKEN.lastIndex;
    return token;
  }

  function string(token: string): string {
    if (!token.startsWith('"')) throw new Malformed();
    return JSON.parse(token) as string; // resolves the escapes
  }

  function value(token: string, depth: number): JsonValue {
    if (token === "{") return members(depth + 1);
    return /^[-0-9]/.test(token) ? new NumberLiteral(token) : string(token);
  }

  // Reads an object's members, after its opening brace. An empty object is refused: an answer has none.
  function members(depth: number): JsonObject {
    if (depth > MAX_DEPTH) throw new Malformed();
    const object = new Map<string, JsonValue>();
    for (;;) {
      const name = string(next());
      if (object.has(name) || next() !== ":") throw new Malformed();
      object.set(name, value(next(), depth));
      const end = next();
      if (end === "}") return object;
      if (end !== ",") throw new Malformed();
    }
  }

  if (next() !== "{") throw new Malformed();
  const object = members(1);
  if (/[^ \t\n\r]/.test(text.slice(position))) throw new Malformed();
  return object;
}

// --- the protocol's shape --------------------------------------------------------------------------------------------

function toAnswer(answer: JsonObject): Answer {
  requireExactly(answer, ["challenge", "solution"]);
  const challenge = object(answer, "challenge");
  requireExactly(challenge, ["parameters", "signature"]);
  const parameters = object(challenge, "parameters");
  requireExactly(parameters, ["algorithm", "cost", "data", "expiresAt", "keyLength", "keyPrefix", "nonce", "salt"]);
  const data = object(parameters, "data");
  requireExactly(data, ["issuedAt"]);
  const solution = object(answer, "solution");
  requireExactly(solution, solution.has("time") ? ["counter", "derivedKey", "time"] : ["counter", "derivedKey"]);
  if (solution.has("time") && !(solution.get("time") instanceof NumberLiteral)) throw new Malformed();

  const algorithm = parameters.get("algorithm");
  if (typeof algorithm !== "string") throw new Malformed();
  return {
    challenge: {
      parameters: {
        algorithm,
        cost: integer(parameters, "cost", 1, MAX_COST),
        data: { issuedAt: integer(data, "issuedAt", 1) },
        expiresAt: integer(parameters, "expiresAt", 1),
        keyLength: integer(parameters, "keyLength", Number.MIN_SAFE_INTEGER),
        keyPrefix: hex(parameters, "keyPrefix", 32),
        nonce: hex(parameters, "nonce", 32),
        salt: hex(parameters, "salt", 32),
      },
      signature: hex(challenge, "signature", 64),
    },
    counter: integer(solution, "counter", 0, MAX_COUNTER),
    derivedKey: hex(solution, "derivedKey", 64),
  };
}

function requireExactly(object: JsonObject, names: readonly string[]): void {
  if (object.size !== names.length || !names.every((name) => object.has(name))) throw new Malformed();
}

function object(parent: JsonObject, name: string): JsonObject {
  const value = parent.get(name);
  if (!(value instanceof Map)) throw new Malformed();
  return value;
}

/** A string of exactly `length` lowercase hex characters. */
function hex(parent: JsonObject, name: string, length: number): string {
  const value = parent.get(name);
  if (typeof value !== "string" || value.length !== length || !/^[0-9a-f]+$/.test(value)) throw new Malformed();
  return value;
}

/** An integer written with plain digits, without fraction or exponent, from `min` to `max`. */
function integer(parent: JsonObject, name: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  const value = parent.get(name);
  if (!(value instanceof NumberLiteral) || !/^-?[0-9]+$/.test(value.text)) throw new Malformed();
  const number = Number(value.text);
  if (number < min || number > max) throw new Malformed();
  return number;
}
