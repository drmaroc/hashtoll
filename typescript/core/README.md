<!-- package-only -->
<p align="center">
  <img src="https://raw.githubusercontent.com/drmaroc/hashtoll/master/assets/logo.svg" alt="" width="96" height="96">
</p>

<h1 align="center">@drmaroc/hashtoll</h1>

<p align="center">
  Proof of work for browser forms, without a framework.<br>
  No puzzle for the visitor, no third party, no cookie, nothing personal stored.
</p>

<p align="center">
  <a href="https://drmaroc.github.io/hashtoll/docs/browser"><b>Documentation</b></a> ·
  <a href="https://drmaroc.github.io/hashtoll/docs/getting-started">Getting started</a> ·
  <a href="https://drmaroc.github.io/hashtoll/docs/protocol">Protocol</a> ·
  <a href="https://drmaroc.github.io/hashtoll/docs/security">Security</a> ·
  <a href="https://github.com/drmaroc/hashtoll">Repository</a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@drmaroc/hashtoll"><img src="https://img.shields.io/npm/v/%40drmaroc%2Fhashtoll" alt="npm"></a>
  <a href="https://github.com/drmaroc/hashtoll/actions/workflows/ci.yml"><img src="https://github.com/drmaroc/hashtoll/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI"></a>
  <a href="https://github.com/drmaroc/hashtoll/blob/master/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="License: Apache-2.0"></a>
</p>
<!-- /package-only -->

hashtoll in the browser, without a framework: fetch a challenge from the server, have it solved, and send the answer
with a form. The server side is the Spring Boot starter,
[`@drmaroc/hashtoll-server`](https://www.npmjs.com/package/@drmaroc/hashtoll-server) on a JavaScript server, or any
server that follows [the protocol](https://drmaroc.github.io/hashtoll/docs/protocol).

The solving is done by the [ALTCHA](https://altcha.org) widget, pinned at version 3.9.2, the version the protocol
follows. This package configures it for a self-hosted server: it fetches challenges from your server and sends nothing
anywhere else.

For React or Angular, take [`@drmaroc/hashtoll-react`](https://www.npmjs.com/package/@drmaroc/hashtoll-react) or
[`@drmaroc/hashtoll-angular`](https://www.npmjs.com/package/@drmaroc/hashtoll-angular) instead: they build on this
package and add a component with states, texts and a retry button.

## Installing

```bash
npm install @drmaroc/hashtoll
```

Node 22 or later to build; any browser with Web Crypto and custom elements to run. ESM only, with type definitions.

## How it works

1. The page fetches a challenge your server signed: `GET /hashtoll/challenge` with the Spring Boot starter.
2. While the visitor fills in the form, the browser tries counters until one solves the challenge (PBKDF2/SHA-256),
   which takes a few seconds.
3. The form is sent with the answer. The server checks the signature, the expiry, the time taken, the work, and that
   the answer was not used before, and refuses the request otherwise.

On the server, with Spring Boot:

```xml
<dependency>
  <groupId>com.drmaroc.hashtoll</groupId>
  <artifactId>hashtoll-spring-boot-starter</artifactId>
  <version><!-- the same version as this package --></version>
</dependency>
```

Set `hashtoll.key` (32 bytes or more, from the environment or a secret store) and mark each protected endpoint
`@HashtollRequired`: see [Spring Boot](https://drmaroc.github.io/hashtoll/docs/spring-boot).

## A form

The widget fills a hidden field, `hashtoll`, with the answer; the form sends it like any other field.

```html
<form method="post" action="/sign-up">
  <input name="email" type="email" required>
  <altcha-widget></altcha-widget>
  <button>Sign up</button>
</form>

<script type="module">
  import { setUpWidgets } from "@drmaroc/hashtoll";

  await setUpWidgets(document.querySelectorAll("altcha-widget"), { challengeUrl: "/hashtoll/challenge" });
</script>
```

Options (`WidgetOptions`):

| Option | Default | |
| --- | --- | --- |
| `challengeUrl` | (required) | The server's challenge endpoint |
| `field` | `hashtoll` | The field to fill: the server's `hashtoll.field` |
| `start` | `onfocus` | When solving starts: `onfocus` (the form gets focus), `onload`, `onsubmit`, or `off` (the visitor ticks the box) |
| `minimumTime` | `4000` | Shortest solving time in milliseconds: above the server's `hashtoll.minimum-time` (3 s by default) by the time a challenge request may take, since the widget counts from before it |
| `language` | the browser's | The labels' language: the widget ships about 50 (`fr`, `ar`, `es`, …) |
| `credentials` | `same-origin` | Whether the challenge request sends cookies |

Labels in a language the widget does not ship, or wording of your own:

```ts
import { setLabels } from "@drmaroc/hashtoll";

setLabels("fr", { label: "Je ne suis pas un robot", verifying: "Vérification…", verified: "Vérifié" });
```

The widget renders the `footer` label as HTML: pass only labels you wrote, never text from users or other untrusted
sources.

## A request the page builds itself

Read the answer from the form and send it in a header, the server's `hashtoll.header`:

```ts
import { withAnswer } from "@drmaroc/hashtoll";

const answer = new FormData(form).get("hashtoll") as string;
await fetch("/sign-up", withAnswer({ method: "POST", body: JSON.stringify(data) }, answer));
```

`appendAnswer(formData, answer)` sets it in `FormData` or `URLSearchParams` instead. In a JSON body, put it in the
top-level member `hashtoll`.

## Without the widget

For a native client, a worker of your own or a test:

```ts
import { encodeAnswer, fetchChallenge, solveChallenge } from "@drmaroc/hashtoll";

const challenge = await fetchChallenge("/hashtoll/challenge");
const solution = await solveChallenge(challenge); // Web Crypto, in this thread
const answer = encodeAnswer(challenge, solution!);
```

`solveChallenge` takes an `AbortSignal`. It runs in the calling thread: in a page, prefer the widget, which spreads the
work over workers and shows progress.

## When the server refuses

Every refusal looks the same: `400`, and with the Spring Boot starter and problem details on, the code
`HASHTOLL_FAILED`. The answer may have expired or been used already: fetch a new challenge (reset the widget) and let
the visitor send again.

## License

Apache License 2.0. The widget is ALTCHA's, under the MIT License: see [`NOTICE`](https://github.com/drmaroc/hashtoll/blob/master/NOTICE).
