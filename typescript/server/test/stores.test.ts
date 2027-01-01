/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { createClient } from "redis";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PostgresUsedAnswers, RedisUsedAnswers, type UsedAnswers } from "../src/index.js";
import { canRunContainers, startContainer } from "./container.js";

const SIGNATURE = "a".repeat(64);
const OTHER = "b".repeat(64);
const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;

/** What every shared store must do. */
function marksOnce(store: () => UsedAnswers) {
  it("marks a challenge once", async () => {
    expect(await store().markUsed(SIGNATURE, inSeconds(60))).toBe(true);
    expect(await store().markUsed(SIGNATURE, inSeconds(60))).toBe(false);
    expect(await store().markUsed(OTHER, inSeconds(60))).toBe(true);
  });

  it("gives one true to many simultaneous marks, from several instances", async () => {
    const instances = Array.from({ length: 20 }, store);

    const marks = await Promise.all(instances.map((instance) => instance.markUsed(SIGNATURE, inSeconds(60))));

    expect(marks.filter((mark) => mark)).toHaveLength(1);
  });
}

describe.skipIf(!canRunContainers)("RedisUsedAnswers", () => {
  const connect = async (port: number) =>
    createClient({ url: `redis://127.0.0.1:${port}`, socket: { reconnectStrategy: false } })
      .on("error", () => {}) // connect() rejects too
      .connect();
  let redis: Awaited<ReturnType<typeof startContainer<Awaited<ReturnType<typeof connect>>>>>;

  beforeAll(async () => {
    redis = await startContainer("public.ecr.aws/docker/library/redis:8-alpine", 6379, {}, connect);
  }, 180_000);
  beforeEach(async () => void (await redis.client.flushAll()));
  afterAll(async () => {
    await redis?.client.close();
    redis?.stop();
  });

  const store = () => new RedisUsedAnswers((command) => redis.client.sendCommand(command));
  marksOnce(store);

  it("lets Redis forget the mark after the last second it must be kept", async () => {
    await store().markUsed(SIGNATURE, inSeconds(100));

    const ttl = await redis.client.ttl(`hashtoll:used:${SIGNATURE}`);
    expect(ttl).toBeGreaterThanOrEqual(99);
    expect(ttl).toBeLessThanOrEqual(101);
  });

  it("fails, and so refuses, when Redis refuses the command", async () => {
    await redis.client.configSet("maxmemory", "1");
    try {
      await expect(store().markUsed(SIGNATURE, inSeconds(60))).rejects.toThrow("OOM");
    } finally {
      await redis.client.configSet("maxmemory", "0");
    }
  });
});

describe.skipIf(!canRunContainers)("PostgresUsedAnswers", () => {
  const connect = async (port: number) => {
    const pool = new pg.Pool({ host: "127.0.0.1", port, user: "postgres", password: "test", database: "postgres" });
    try {
      await pool.query("select 1");
      return pool;
    } catch (error) {
      await pool.end();
      throw error;
    }
  };
  let postgres: Awaited<ReturnType<typeof startContainer<pg.Pool>>>;

  beforeAll(async () => {
    const image = "public.ecr.aws/docker/library/postgres:18-alpine";
    postgres = await startContainer(image, 5432, { POSTGRES_PASSWORD: "test" }, connect);
    await postgres.client.query(readFileSync(join(import.meta.dirname, "../schema.sql"), "utf8"));
  }, 180_000);
  beforeEach(async () => void (await postgres.client.query("truncate hashtoll_used_answer")));
  afterAll(async () => {
    await postgres?.client.end();
    postgres?.stop();
  });

  const on = (client: pg.Pool | pg.PoolClient, options = {}) =>
    new PostgresUsedAnswers(async (sql, parameters) => (await client.query(sql, parameters)).rowCount, options);
  const store = () => on(postgres.client);
  const signatures = async () =>
    (await postgres.client.query("select signature from hashtoll_used_answer order by 1")).rows.map((r) => r.signature);
  marksOnce(store);

  it("keeps a surrounding transaction usable after a reused answer", async () => {
    const client = await postgres.client.connect();
    try {
      await client.query("begin");
      expect(await on(client).markUsed(SIGNATURE, inSeconds(60))).toBe(true);
      expect(await on(client).markUsed(SIGNATURE, inSeconds(60))).toBe(false);
      expect((await client.query("select 1 as one")).rows).toEqual([{ one: 1 }]);
      await client.query("commit");
    } finally {
      client.release();
    }
    expect(await signatures()).toEqual([SIGNATURE]);
  });

  it("deletes the rows no longer needed, once a minute at most", async () => {
    const keepUntil = inSeconds(0);
    let now = keepUntil;
    const used = on(postgres.client, { now: () => now * 1000 });

    await used.markUsed(SIGNATURE, keepUntil); // purges for the first time
    now = keepUntil + 59;
    await used.markUsed(OTHER, now + 600);
    expect(await signatures()).toEqual([SIGNATURE, OTHER]);
    now = keepUntil + 61;
    await used.markUsed("c".repeat(64), now + 600);
    expect(await signatures()).toEqual([OTHER, "c".repeat(64)]);
  });

  it("keeps the mark when cleaning up fails", async () => {
    const used = new PostgresUsedAnswers(async (sql) => {
      if (sql.startsWith("delete")) throw new Error("no right to delete");
      return 1;
    });

    expect(await used.markUsed(SIGNATURE, inSeconds(60))).toBe(true);
    await expect(used.purgeExpired()).rejects.toThrow("no right to delete");
  });

  it("fails, and so refuses, when the table is missing", async () => {
    await expect(on(postgres.client, { table: "missing" }).markUsed(SIGNATURE, inSeconds(60))).rejects.toThrow();
  });
});

describe("the PostgreSQL table", () => {
  const statements = (path: string) =>
    readFileSync(join(import.meta.dirname, path), "utf8").replace(/^--.*\n/gm, "").trim();

  it("is the same as the Spring Boot starter's, so that both can share it", () => {
    const starter = "../../../java/spring-boot-starter/src/main/resources/com/drmaroc/hashtoll/spring/jdbc/schema.sql";
    expect(statements("../schema.sql")).toBe(statements(starter));
  });

  it.each(["", "used answers", "used;drop table x", 'a"b', "a.b.c", "1a"])("is refused when named %j", (table) => {
    expect(() => new PostgresUsedAnswers(async () => 1, { table })).toThrow(TypeError);
  });
});
