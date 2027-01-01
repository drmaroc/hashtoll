/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import type { UsedAnswers } from "./used-answers.js";

/** Runs one SQL statement with its parameters (`$1`, `$2`), and gives the number of rows it changed. */
export type SqlExecutor = (sql: string, parameters: (string | number)[]) => Promise<number | null>;

/** Options of {@link PostgresUsedAnswers}. */
export interface PostgresUsedAnswersOptions {
  /** The table, optionally qualified by its schema. Default: `hashtoll_used_answer`. */
  readonly table?: string | undefined;
  /** The current time in milliseconds, `Date.now` unless a test gives another. */
  readonly now?: (() => number) | undefined;
}

const TABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;

const PURGE_INTERVAL_SECONDS = 60;

/** A Java application sharing the table writes the challenge's own expiry: its rows are kept this much longer. */
const PURGE_GRACE_SECONDS = 60;

/**
 * Used challenges in a PostgreSQL table, shared by every instance of the application. Create the table with the
 * application's migrations, from the package's `schema.sql`. It uses the application's own client, through a function
 * that runs one statement:
 *
 * ```ts
 * new PostgresUsedAnswers(async (sql, parameters) => (await pool.query(sql, parameters)).rowCount); // pg
 * ```
 *
 * The table's primary key makes each mark atomic. A reused answer is no error for the database, so it does not abort a
 * surrounding transaction; but a mark made in a transaction that is rolled back is undone with it, and the answer can be
 * used again: outside tests, run the statement outside the application's transactions.
 *
 * Rows no longer needed are deleted along with a mark, once a minute at most.
 */
export class PostgresUsedAnswers implements UsedAnswers {
  readonly #execute: SqlExecutor;
  readonly #table: string;
  readonly #now: () => number;
  #nextPurge = 0;

  /** @throws TypeError when `table` is not a plain name: it goes into the SQL as it is */
  constructor(
    execute: SqlExecutor,
    { table = "hashtoll_used_answer", now = Date.now }: PostgresUsedAnswersOptions = {},
  ) {
    if (!TABLE_NAME.test(table)) throw new TypeError("table must be a plain name, optionally qualified by a schema");
    this.#execute = execute;
    this.#table = table;
    this.#now = now;
  }

  async markUsed(signature: string, keepUntil: number): Promise<boolean> {
    const inserted = await this.#execute(
      `insert into ${this.#table} (signature, expires_at) values ($1, to_timestamp($2)) on conflict do nothing`,
      [signature, keepUntil],
    );
    const now = this.#seconds();
    if (now >= this.#nextPurge) {
      this.#nextPurge = now + PURGE_INTERVAL_SECONDS;
      // The mark is made: a failure to clean up must not refuse the answer. The next minute tries again.
      await this.purgeExpired().catch(() => {});
    }
    return inserted === 1;
  }

  /** Deletes the rows no longer needed. `markUsed` does it already; call it to clean up on a schedule of your own. */
  async purgeExpired(): Promise<void> {
    await this.#execute(`delete from ${this.#table} where expires_at < to_timestamp($1)`, [
      this.#seconds() - PURGE_GRACE_SECONDS,
    ]);
  }

  #seconds(): number {
    return Math.floor(this.#now() / 1000);
  }
}
