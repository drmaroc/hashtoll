---
title: "Getting started"
description: "Protect a form with the Spring Boot starter and the React component, in four steps."
sidebar_position: 2
---

This page protects one form: a Spring Boot endpoint, and a React form that sends to it. For a page without a framework,
see [Browser, no framework](./browser.md); for Java without Spring, [Plain Java](./java.md); for a
Node server, [JavaScript server](./javascript-server.md).

## 1. Install

The packages are on Maven Central and the npm registry: no token or repository setting is needed.

**Maven** (Java 21 or later):

```xml
<dependency>
  <groupId>com.drmaroc.hashtoll</groupId>
  <artifactId>hashtoll-spring-boot-starter</artifactId>
  <version>0.2.1</version>
</dependency>
```

**npm** (Node 22 or later to build):

```bash
npm install @drmaroc/hashtoll-react   # or @drmaroc/hashtoll-angular
```

## 2. Set the key

The key signs every challenge. Use at least 32 bytes of random text, from the environment or a secret store, and the
same key on every instance:

```properties
hashtoll.key=${HASHTOLL_KEY}
```

```bash
openssl rand -base64 48   # one way to make a key
```

The application does not start without a key, or with one shorter than 32 bytes.

## 3. Protect the endpoint

```java
@PostMapping("/sign-up")
@HashtollRequired
ResponseEntity<Void> signUp(@RequestBody SignUp form) {
    // runs only after the answer was accepted
}
```

The starter serves challenges at `GET /hashtoll/challenge`. If you use Spring Security, permit that path: it is
public.

## 4. Add the component to the form

```tsx
"use client";

import { useState } from "react";
import { Hashtoll, type HashtollState } from "@drmaroc/hashtoll-react";

export function SignUp() {
  const [state, setState] = useState<HashtollState>("working");
  return (
    <form method="post" action="/sign-up">
      <input name="email" type="email" required />
      <Hashtoll challengeUrl="/hashtoll/challenge" onStateChange={setState} />
      <button disabled={state !== "ready"}>Sign up</button>
    </form>
  );
}
```

The component fetches a challenge as soon as the form is shown, solves it, and puts the answer in a hidden field named
`hashtoll`. Keep the button disabled until the state is `ready`.

With Angular, the component is a form control: see [Angular](./angular.md).

## Before production

- Put a **rate limit** in front of the challenge endpoint and the protected endpoints.
- With several instances, or in production, use the **JDBC store**: `hashtoll.store=jdbc`. See
  [Spring Boot](./spring-boot.md#stores).
- Read [Security](./security.md).
