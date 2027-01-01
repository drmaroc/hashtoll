---
title: "React"
description: "The @drmaroc/hashtoll-react component for React and Next.js forms."
sidebar_position: 7
custom_edit_url: https://github.com/drmaroc/hashtoll/blob/v0.3.0/typescript/react/README.md
---

<!-- Generated from typescript/react/README.md by scripts/sync-docs.mjs: edit that file, not this one. -->
hashtoll for React and Next.js forms: one component inside the form. It fetches a challenge from your server as soon
as the form is shown, solves it without any action from the visitor, and puts the answer in a hidden field. The server
side is the Spring Boot starter,
[`@drmaroc/hashtoll-server`](https://www.npmjs.com/package/@drmaroc/hashtoll-server) on a JavaScript server, Next.js
included, or any server that follows [the protocol](./protocol.md).

React 19. It works in Next.js client components: the package is marked `"use client"`, and the widget is rendered in
the browser only, after the component is mounted.

## Installing

```bash
npm install @drmaroc/hashtoll-react
```

React 19; Node 22 or later to build. Add [`@drmaroc/hashtoll`](https://www.npmjs.com/package/@drmaroc/hashtoll)
(`npm install @drmaroc/hashtoll`) only to import its helpers, such as `withAnswer` below.

On the server, the Spring Boot starter (`com.drmaroc.hashtoll:hashtoll-spring-boot-starter`, the same version) serves
challenges at `GET /hashtoll/challenge` and checks the answer on every endpoint marked `@HashtollRequired`: see
[Spring Boot](./spring-boot.md).

## A form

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

Keep the submit button disabled until the state is `ready`: until then the form has no answer and the server refuses
it.

## Props

| Prop | Default | |
| --- | --- | --- |
| `challengeUrl` | (required) | The server's challenge endpoint |
| `field` | `hashtoll` | The hidden field the answer goes in: the server's `hashtoll.field` |
| `minimumTime` | `4000` | Shortest solving time in milliseconds: above the server's `hashtoll.minimum-time` (3 s by default) by the time a challenge request may take |
| `credentials` | `same-origin` | Whether the challenge request sends cookies |
| `labels` | English | The texts, in the page's language (below) |
| `dir` | inherited | `ltr`, `rtl` or `auto` |
| `className`, `style` | | For the component's element, which carries `data-state` |
| `onAnswer` | | Each new answer, for a request the page builds itself |
| `onStateChange` | | `working`, `ready`, `failed` or `expired` |
| `onError` | | Why fetching or solving failed, for logs; the visitor sees the `failed` label |
| `ref` | | `reset()`: fetch and solve a new challenge |

## States and texts

The component shows one line of status, announced politely to screen readers, and a button only when the check
failed. Pass every text in the page's language:

```tsx
<Hashtoll
  challengeUrl="/hashtoll/challenge"
  dir="rtl"
  labels={{
    working: "جارٍ التحقق…",
    ready: "جاهز للإرسال.",
    failed: "تعذّر إتمام التحقق.",
    expired: "انتهت صلاحية التحقق، جارٍ التحقق من جديد…",
    retry: "إعادة المحاولة",
  }}
/>
```

| State | When | Label |
| --- | --- | --- |
| `working` | Fetching a challenge and solving it | `working` |
| `ready` | The answer is in the form | `ready` |
| `failed` | Fetching or solving failed; a button lets the visitor try again | `failed`, `retry` |
| `expired` | The answer expired before the form was sent; a new challenge is on its way | `expired` |

The component has no colors of its own. Style it with `className` and `[data-state="…"]`: the status is a `span`
with `role="status"`, the button a plain `button`.

## When the server refuses, or the form stays on the page

Each answer is accepted once. After the server refuses the form, or after a form sent with `fetch` that stays on the
page, call `reset()`:

```tsx
const hashtoll = useRef<HashtollHandle>(null);
// …
<Hashtoll challengeUrl="/hashtoll/challenge" ref={hashtoll} />
// after the response:
hashtoll.current?.reset();
```

## A request the page builds itself

Keep the answer from `onAnswer` and send it in a header with `withAnswer` from `@drmaroc/hashtoll`:

```tsx
import { withAnswer } from "@drmaroc/hashtoll";

const [answer, setAnswer] = useState<string>();
// <Hashtoll challengeUrl="/hashtoll/challenge" onAnswer={setAnswer} />
await fetch("/api/sign-up", withAnswer({ method: "POST", body: JSON.stringify(data) }, answer!));
```

With Next.js, a server that proxies the form to your backend sends the field or header on unchanged.

