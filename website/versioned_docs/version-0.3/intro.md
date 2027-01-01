---
title: "What is hashtoll"
description: "A self-hosted proof of work that refuses automated form submissions."
sidebar_position: 1
slug: /
---

hashtoll is a self-hosted proof of work that refuses automated form submissions. Before a form is sent, the browser
spends a few seconds, in the background while the visitor fills it in, finding the number that solves a challenge your
server signed. The server checks the answer and refuses the request when it is wrong, forged, expired, too fast or used
before.

One request costs a visitor nothing they notice; thousands cost a bot real computing time. There is no puzzle to solve,
no third party, no cookie, and nothing personal stored.

## How it works

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Your server
    B->>S: GET /hashtoll/challenge
    S-->>B: signed challenge (nothing stored)
    Note over B: tries counters until the derived key<br/>matches the challenge (PBKDF2/SHA-256)
    B->>S: POST /sign-up with the answer
    Note over S: signature, expiry, minimum time,<br/>work, not used before
    S-->>B: handled, or 400 HASHTOLL_FAILED
```

1. The browser fetches a **challenge**. The server draws a secret counter, derives a key from it and signs the
   challenge's parameters with its key. It stores nothing.
2. The browser does the **work**: it tries counters until the key it derives starts like the challenge's. Each try
   costs thousands of PBKDF2 iterations.
3. The form is sent with the **answer**. The server checks, in order: the shape, the algorithm, its own signature, the
   expiry, the minimum time since issue, the work, and that the challenge was not used before. Every refusal is the
   same `400 HASHTOLL_FAILED`.

The details are in the [protocol](./protocol.md).

## What it is not

hashtoll makes mass submission costly; it does not tell a person from a program. A person filling a form by hand, or
someone willing to pay for the computing, still gets through. Use it with a rate limit: see [Security](./security.md).

## Packages

All released together, at one version.

| Package | For |
| --- | --- |
| `com.drmaroc.hashtoll:hashtoll-core` | [Plain Java](./java.md): issuing and checking challenges in any Java application, no dependency beyond the JDK |
| `com.drmaroc.hashtoll:hashtoll-spring-boot-starter` | [Spring Boot](./spring-boot.md): settings, the challenge endpoint, `@HashtollRequired`, stores, metrics |
| `com.drmaroc.hashtoll:hashtoll-test` | [A solver for tests](./spring-boot.md#testing): answers an application accepts, in test scope only |
| `@drmaroc/hashtoll-server` | [A JavaScript server](./javascript-server.md): Next.js, Hono, Express, Fastify; memory, Redis and PostgreSQL stores |
| `@drmaroc/hashtoll` | [The browser](./browser.md), without a framework |
| `@drmaroc/hashtoll-react` | [React](./react.md) and Next.js forms |
| `@drmaroc/hashtoll-angular` | [Angular](./angular.md) forms, with server-side rendering |

The challenge format is that of the [ALTCHA](https://altcha.org) widget, which the browser packages use to solve it.
