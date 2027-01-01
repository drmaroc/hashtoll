---
title: "JavaScript server"
description: "The @drmaroc/hashtoll-server package: Next.js, Hono, Express, Fastify, and stores for used answers."
sidebar_position: 5
custom_edit_url: https://github.com/drmaroc/hashtoll/blob/v0.3.0/typescript/server/README.md
---

<!-- Generated from typescript/server/README.md by scripts/sync-docs.mjs: edit that file, not this one. -->
hashtoll on a JavaScript server: it issues the challenges browsers solve, checks the answers forms send back, and
accepts each once. It uses Web Crypto and the standard `Request` and `Response`, and has no dependency. In the browser,
use [`@drmaroc/hashtoll-react`](https://www.npmjs.com/package/@drmaroc/hashtoll-react),
[`@drmaroc/hashtoll-angular`](https://www.npmjs.com/package/@drmaroc/hashtoll-angular) or
[`@drmaroc/hashtoll`](https://www.npmjs.com/package/@drmaroc/hashtoll).

## Installing

```bash
npm install @drmaroc/hashtoll-server
```

Node 22 or later. ESM only, with type definitions.

## Using it

Create one `hashtoll` for the application:

```ts
// hashtoll.ts
import { InMemoryUsedAnswers, createHashtoll } from "@drmaroc/hashtoll-server";

export const hashtoll = createHashtoll({
  key: process.env.HASHTOLL_KEY!, // openssl rand -base64 48
  usedAnswers: new InMemoryUsedAnswers(), // one process only: see "Used answers"
  onStoreError: (error) => console.error("hashtoll: the store of used answers failed", error),
});
```

The key signs every challenge: at least 32 bytes, from the environment or a secret store, never in code, and the same on
every instance. `createHashtoll` throws without it.

Then serve challenges at a public endpoint, and check each protected request before doing any of its work.

### Next.js

```ts
// app/hashtoll/challenge/route.ts
import { connection } from "next/server";
import { hashtoll } from "@/hashtoll";

export async function GET() {
  await connection(); // a new challenge for each request, never one made at build time
  return hashtoll.challengeResponse();
}
```

```ts
// app/sign-up/route.ts
import { refusalResponse } from "@drmaroc/hashtoll-server";
import { hashtoll } from "@/hashtoll";

export async function POST(request: Request) {
  const { accepted } = await hashtoll.checkRequest(request);
  if (!accepted) return refusalResponse();

  const form = await request.formData();
  // …
}
```

In a server action, which receives the form already read: `await hashtoll.check(formData.get("hashtoll"))`.

### Hono

```ts
app.get("/hashtoll/challenge", () => hashtoll.challengeResponse());

app.post("/sign-up", async (c) => {
  const { accepted } = await hashtoll.checkRequest(c.req.raw);
  if (!accepted) return refusalResponse();

  const form = await c.req.formData();
  // …
});
```

### Express

Express reads the body itself, so pass the answer to `check`:

```ts
app.use(express.urlencoded(), express.json());

app.get("/hashtoll/challenge", async (req, res) => {
  res.set("Cache-Control", "no-store").json(await hashtoll.issue());
});

app.post("/sign-up", async (req, res) => {
  const { accepted } = await hashtoll.check(req.get("Hashtoll") ?? req.body?.hashtoll);
  if (!accepted) return res.status(400).type("application/problem+json").send(JSON.stringify(REFUSAL));
  // …
});
```

### Fastify

```ts
await app.register(import("@fastify/formbody")); // for HTML forms; JSON needs nothing

app.get("/hashtoll/challenge", async (request, reply) => {
  reply.header("Cache-Control", "no-store");
  return hashtoll.issue();
});

app.post("/sign-up", async (request, reply) => {
  const { accepted } = await hashtoll.check(request.headers.hashtoll ?? request.body?.hashtoll);
  if (!accepted) return reply.code(400).type("application/problem+json").send(JSON.stringify(REFUSAL));
  // …
});
```

## Where the answer is read

`checkRequest` looks for the answer in this order:

1. the `Hashtoll` header;
2. for a form (`application/x-www-form-urlencoded` or `multipart/form-data`), the `hashtoll` field;
3. for a JSON body (`application/json` or `application/*+json`), the top-level `hashtoll` member.

It reads a copy of the body, up to `maxBodyBytes` (64 KB by default), so the application can still read the request's
own; call it before reading the body yourself. A larger body is refused: for a form with files, send the answer in the
header, or raise the limit.

`check(answer)` takes the answer from wherever you have it. Anything but a right answer is a refusal, never an error.

## Refusals

Answer every refusal in the same way. `refusalResponse()` is a `400` with this problem detail, and `REFUSAL` is its
content, the same as the Spring Boot starter's:

```json
{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "The request could not be verified. Reload the page and try again.",
  "code": "HASHTOLL_FAILED"
}
```

The result does not say which check failed, on purpose: a client could use it to adjust. The package logs nothing.

## Used answers

Each answer is accepted once, which takes a store that remembers the used ones until they expire. It holds a challenge's
signature and nothing personal. There is no default: the right one depends on how the application runs.

**`InMemoryUsedAnswers` is for an application that runs as a single process.** On serverless, in a cluster or with
several instances, each has its own memory, and the same answer could be accepted once by each: use a store they all
share. It also forgets on restart, and once it holds `maxSize` used answers (100 000 by default) it refuses every answer
until some expire.

When a store fails, the answer is refused like any other. `onStoreError` receives the error: log or count it, or a store
that is down looks like a wave of bad answers.

### Redis

```ts
import { RedisUsedAnswers } from "@drmaroc/hashtoll-server";

new RedisUsedAnswers((command) => client.sendCommand(command)); // redis
new RedisUsedAnswers(([name, ...args]) => client.call(name!, ...args)); // ioredis
```

Each used answer is one key, `hashtoll:used:…` (`prefix` changes that), which Redis forgets by itself. Use a Redis that
does not evict keys (`maxmemory-policy noeviction`, its default): an evicted key is a used answer accepted again.

### PostgreSQL

```ts
import { PostgresUsedAnswers } from "@drmaroc/hashtoll-server";

new PostgresUsedAnswers(async (sql, parameters) => (await pool.query(sql, parameters)).rowCount); // pg
```

Create the table with your migrations, from the package's `schema.sql`:

```sql
create table hashtoll_used_answer (
    signature  char(64)                 not null,
    expires_at timestamp with time zone not null,
    constraint hashtoll_used_answer_pk primary key (signature)
);

create index hashtoll_used_answer_expires_at on hashtoll_used_answer (expires_at);
```

It is the Spring Boot starter's table, so Java and JavaScript instances with the same key can share it. `table` changes
its name. Rows are deleted once they are no longer needed, along with a mark and once a minute at most; the database user
needs the rights to insert and delete.

Use the pool, not a transaction's client: a mark made in a transaction that is rolled back is undone with it, and the
answer can be used again.

### Your own

Implement `UsedAnswers`: one method, `markUsed(signature, keepUntil)`, which checks and marks in one atomic step and
gives `true` only when it recorded a new mark.

## Options

| Option | Default | |
| --- | --- | --- |
| `key` | (required) | The signing key, at least 32 bytes in UTF-8 |
| `previousKey` | none | A key being retired, still accepted for the challenges it signed |
| `usedAnswers` | (required) | The store of used answers |
| `onStoreError` | none | Receives the error when the store fails |
| `header` | `Hashtoll` | The request header that may carry the answer |
| `field` | `hashtoll` | The form field, or top-level JSON member, that may carry the answer |
| `maxBodyBytes` | `65536` | The largest body `checkRequest` reads to find the answer |
| `settings.cost` | `5000` | PBKDF2 iterations for each try |
| `settings.counterMin`, `settings.counterMax` | `5000`, `10000` | The range of the secret counter: the client's work is about the counter times `cost` |
| `settings.expirySeconds` | `600` | How long a challenge can be answered |
| `settings.minimumSeconds` | `3` | How soon after issue an answer is accepted at the earliest; `0` turns the check off |

To change the key, set the new one as `key` and the old one as `previousKey`, on every instance at once. After one
`expirySeconds`, remove `previousKey`.

## Before production

- **Rate-limit** the challenge endpoint and every protected endpoint, by client address: each challenge and each answer
  costs a key derivation. Trust forwarded addresses only from your own proxy.
- Use a **store every instance shares**.
- Read [Security](./security.md).

