/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Remembers which challenges were used, so each is accepted once (check 7 of the protocol).
 *
 * A challenge is identified by its signature, 64 lowercase hex characters. A store is given nothing else about the
 * answer, the client or the form, so it holds no personal data.
 *
 * Every instance of the application that checks answers must share one store. {@link InMemoryUsedAnswers} is for an
 * application that runs as a single process.
 */
export interface UsedAnswers {
  /**
   * Marks a challenge used, in one atomic step: of two calls with the same signature, even at the same time or from
   * different instances, at most one gives `true`. Reading first and writing after is not enough.
   *
   * Never give `true` without having recorded the mark. When the store fails, throw or give `false`: the answer is
   * refused.
   *
   * @param signature - the challenge's signature
   * @param keepUntil - the Unix time, in seconds, until which the mark must be kept: one minute past the challenge's
   *   expiry, which covers the differences between the instances' clocks
   * @returns `true` when the challenge was not marked before and is now; `false` otherwise
   */
  markUsed(signature: string, keepUntil: number): boolean | Promise<boolean>;
}

/** The default bound of {@link InMemoryUsedAnswers}. */
export const DEFAULT_MAX_SIZE = 100_000;

const PURGE_INTERVAL_SECONDS = 60;

/** Options of {@link InMemoryUsedAnswers}. */
export interface InMemoryUsedAnswersOptions {
  /** The most marks held. Size it above the number of answers accepted during one expiry. Default: 100 000. */
  readonly maxSize?: number | undefined;
  /** The current time in milliseconds, `Date.now` unless a test gives another. */
  readonly now?: (() => number) | undefined;
}

/**
 * Used challenges kept in this process's memory, **for an application that runs as a single process**. With several
 * instances, a cluster or serverless functions, each has its own memory, and the same answer could be accepted once by
 * each: use a shared store there. Marks are also lost on a restart.
 *
 * It is bounded and fails closed: when full of marks that must still be kept, it refuses new answers rather than forget
 * a used challenge early.
 */
export class InMemoryUsedAnswers implements UsedAnswers {
  readonly #marks = new Map<string, number>();
  readonly #maxSize: number;
  readonly #now: () => number;
  #nextPurge = 0;

  /** @throws RangeError when `maxSize` is not a whole number of at least 1 */
  constructor({ maxSize = DEFAULT_MAX_SIZE, now = Date.now }: InMemoryUsedAnswersOptions = {}) {
    if (!Number.isSafeInteger(maxSize) || maxSize < 1) throw new RangeError("maxSize must be at least 1");
    this.#maxSize = maxSize;
    this.#now = now;
  }

  /** How many marks are held, those no longer needed included until they are forgotten; for metrics. */
  get size(): number {
    return this.#marks.size;
  }

  // Synchronous on purpose: nothing else runs between the look-up and the mark, which makes them one atomic step.
  markUsed(signature: string, keepUntil: number): boolean {
    const now = Math.floor(this.#now() / 1000);
    if (now >= this.#nextPurge || this.#marks.size >= this.#maxSize) this.#purge(now);
    if (this.#marks.has(signature) || this.#marks.size >= this.#maxSize) return false;
    this.#marks.set(signature, keepUntil);
    return true;
  }

  #purge(now: number): void {
    for (const [signature, keepUntil] of this.#marks) {
      if (keepUntil < now) this.#marks.delete(signature);
    }
    this.#nextPurge = now + PURGE_INTERVAL_SECONDS;
  }
}
