/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import type { UsedAnswers } from "./used-answers.js";

/** Sends one command to Redis, given as its words, and gives the reply. */
export type RedisCommandSender = (command: string[]) => Promise<unknown>;

/** Options of {@link RedisUsedAnswers}. */
export interface RedisUsedAnswersOptions {
  /** What the keys start with. Default: `hashtoll:used:`. */
  readonly prefix?: string | undefined;
  /** The current time in milliseconds, `Date.now` unless a test gives another. */
  readonly now?: (() => number) | undefined;
}

/**
 * Used challenges in Redis, shared by every instance of the application. It uses the application's own client, through
 * a function that sends one command:
 *
 * ```ts
 * new RedisUsedAnswers((command) => client.sendCommand(command)); // redis
 * new RedisUsedAnswers(([name, ...args]) => client.call(name!, ...args)); // ioredis
 * ```
 *
 * Each mark is one `SET … EX … NX`, atomic, which Redis forgets by itself. The Redis must not evict keys
 * (`maxmemory-policy noeviction`, its default): an evicted mark is a used answer accepted again.
 */
export class RedisUsedAnswers implements UsedAnswers {
  readonly #send: RedisCommandSender;
  readonly #prefix: string;
  readonly #now: () => number;

  constructor(send: RedisCommandSender, { prefix = "hashtoll:used:", now = Date.now }: RedisUsedAnswersOptions = {}) {
    this.#send = send;
    this.#prefix = prefix;
    this.#now = now;
  }

  async markUsed(signature: string, keepUntil: number): Promise<boolean> {
    // A duration, not a date, so that it does not depend on the clock of the Redis server.
    const seconds = Math.max(1, keepUntil - Math.floor(this.#now() / 1000) + 1);
    const reply = await this.#send(["SET", this.#prefix + signature, "1", "EX", String(seconds), "NX"]);
    return String(reply) === "OK"; // nil when the key was there already
  }
}
