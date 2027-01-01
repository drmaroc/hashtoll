<p align="center">
  <img src="assets/logo.svg" alt="" width="96" height="96">
</p>

<h1 align="center">hashtoll</h1>

<p align="center">
  A self-hosted proof of work that refuses automated form submissions.<br>
  No puzzle for the visitor, no third party, no cookie, nothing personal stored.
</p>

<p align="center">
  <a href="https://drmaroc.github.io/hashtoll/"><b>Documentation</b></a>
</p>

<p align="center">
  <a href="https://github.com/drmaroc/hashtoll/actions/workflows/ci.yml"><img src="https://github.com/drmaroc/hashtoll/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI"></a>
  <a href="https://github.com/drmaroc/hashtoll/releases"><img src="https://img.shields.io/github/v/release/drmaroc/hashtoll?sort=semver" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="License: Apache-2.0"></a>
</p>

---

Before a form is sent, the browser spends a few seconds, in the background while the visitor fills it in, finding the
number that solves a challenge your server signed. The server checks the answer and refuses the request when it is
wrong, forged, expired, too fast or used before. One request costs a visitor nothing they notice; thousands cost a bot
real computing time.

## Why hashtoll

- **Self-hosted.** Your server issues and checks every challenge. No request leaves for a third-party service, and
  there is nothing to sign up for.
- **Private by design.** No cookie, no fingerprinting, no tracking. The server stores nothing but the challenges
  already used, until they expire.
- **Nothing to solve.** No images, no puzzle, no checkbox: the work happens in the background.
- **Stateless issuing.** A challenge is signed, not stored: any instance that holds the key can check it.
- **One refusal.** Every failed check gets the same `400 HASHTOLL_FAILED`, so a client learns nothing about why.
- **A protocol, with test cases.** The Java and TypeScript packages run the same shared
  [test cases](protocol/test-cases); any server that follows [the protocol](protocol/README.md) works with the browser
  packages.

hashtoll makes mass submission costly; it does not tell a person from a program. Use it with a rate limit.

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

The challenge format is that of the [ALTCHA](https://altcha.org) widget, which the browser packages use to solve it.

## Quick start

**Server (Spring Boot).** Set a signing key of at least 32 bytes, from the environment or a secret store, and mark the
endpoints that need an answer:

```properties
hashtoll.key=${HASHTOLL_KEY}
```

```java
@PostMapping("/sign-up")
@HashtollRequired
ResponseEntity<Void> signUp(@RequestBody SignUp form) { … }
```

The starter serves challenges at `GET /hashtoll/challenge` and takes the answer from the `Hashtoll` header, or from
the `hashtoll` field of a form or JSON body.

**Server (JavaScript).** With Next.js, Hono or anything that has `Request` and `Response`; Express and Fastify too:

```ts
const hashtoll = createHashtoll({ key: process.env.HASHTOLL_KEY!, usedAnswers });

// GET /hashtoll/challenge
return hashtoll.challengeResponse();

// POST /sign-up
const { accepted } = await hashtoll.checkRequest(request);
if (!accepted) return refusalResponse();
```

**Browser (React).** Put the component inside the form, and send the form once it is ready:

```tsx
const [state, setState] = useState<HashtollState>("working");

<form method="post" action="/sign-up">
  <input name="email" type="email" required />
  <Hashtoll challengeUrl="/hashtoll/challenge" onStateChange={setState} />
  <button disabled={state !== "ready"}>Sign up</button>
</form>
```

**Browser (no framework):**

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

## Packages

All released together, at one version.

| Package | For |
| --- | --- |
| [`com.drmaroc.hashtoll:hashtoll-core`](java/core/src/main/java/com/drmaroc/hashtoll/package-info.java) | Issuing and checking challenges in any Java application (Java 21+); no dependency beyond the JDK |
| [`com.drmaroc.hashtoll:hashtoll-spring-boot-starter`](java/spring-boot-starter/src/main/java/com/drmaroc/hashtoll/spring/package-info.java) | Spring Boot 4: settings, the challenge endpoint, `@HashtollRequired`, memory and JDBC stores for used answers, Micrometer metrics |
| [`com.drmaroc.hashtoll:hashtoll-test`](java/test/src/main/java/com/drmaroc/hashtoll/test/package-info.java) | A solver for applications' tests: answers the server accepts, made the way a browser does; test scope only |
| [`@drmaroc/hashtoll-server`](typescript/server/README.md) | Issuing and checking challenges on a JavaScript server (Node 22+), with memory, Redis and PostgreSQL stores for used answers; no dependency |
| [`@drmaroc/hashtoll`](typescript/core/README.md) | The browser, without a framework: fetching a challenge, solving it, attaching the answer to a form or a request |
| [`@drmaroc/hashtoll-react`](typescript/react/README.md) | A React 19 component for forms, usable in Next.js client components |
| [`@drmaroc/hashtoll-angular`](typescript/angular/README.md) | An Angular 22 component for forms, a form control, with server-side rendering |

## Installing

Every package is released at the same version, to Maven Central and the npm registry: see the
[releases](https://github.com/drmaroc/hashtoll/releases). Neither needs a token or a repository setting. Every
release is on GitHub Packages too (which needs a GitHub token with `read:packages`). 0.1.0 is on the npm registry
and GitHub Packages, not on Maven Central.

**Java** (Java 21 or later):

```xml
<dependency>
  <groupId>com.drmaroc.hashtoll</groupId>
  <artifactId>hashtoll-spring-boot-starter</artifactId> <!-- or hashtoll-core, without Spring -->
  <version>0.3.0</version>
</dependency>
```

**JavaScript server** (Node 22 or later):

```bash
npm install @drmaroc/hashtoll-server
```

**Browser** (Node 22 or later to build):

```bash
npm install @drmaroc/hashtoll-react     # React
npm install @drmaroc/hashtoll-angular   # Angular
npm install @drmaroc/hashtoll           # without a framework
```

Every file on Maven Central is signed, and every npm package carries a provenance statement linking it to the release
workflow run that built it (`npm audit signatures` checks it).

## In production

- **Rate-limit** the challenge endpoint and every protected endpoint, by client address.
- **Use a shared store** when several instances check answers, and in production: JDBC (`hashtoll.store=jdbc`) in Java,
  Redis or PostgreSQL in JavaScript. The memory store is each process's own, and refuses every answer once full.
- **Send the answer in the header** for endpoints whose JSON bodies exceed 64 KB, or raise the
  limit (`hashtoll.max-body-size`, `maxBodyBytes`).

[SECURITY.md](SECURITY.md) says what hashtoll does and does not protect against, and how to report a vulnerability.

## Repository

| Path | What |
| --- | --- |
| [`protocol/`](protocol/README.md) | The protocol, the contract between server and browser, and its shared test cases |
| `java/core`, `java/spring-boot-starter` | The Java packages; `java/e2e-server` is the server of the browser tests, never published |
| `typescript/server` | The package for JavaScript servers |
| `typescript/core`, `typescript/react`, `typescript/angular` | The browser packages; `typescript/e2e` holds the browser tests (Playwright) |
| [`website/`](website/README.md) | The documentation site (Docusaurus), deployed to GitHub Pages |

### Building

```bash
./mvnw verify                                  # Java packages
(cd typescript && npm ci && npm run build && npm test)   # TypeScript packages
./mvnw -pl java/e2e-server -am package -DskipTests && (cd typescript && npm run e2e)   # browser tests
```

Java 21 or later, Node 22 or later. [CONTRIBUTING.md](CONTRIBUTING.md) covers branches, commits and changing the
protocol.

### Releasing

Actions → **Release · prepare** → Run workflow, from `master`. It opens a release pull request with the version the
Conventional Commits call for (below 1.0, a breaking change bumps the minor and anything else the patch) and the
release notes; edit the notes in its description if needed. Merging it tags the version, publishes the notes as a
GitHub release and publishes the packages, then opens a pull request that moves `master` to the next development
version (the next patch, as a snapshot) and adds the release's docs version to the site: merge it. A failed
publication is resumed with "Re-run failed jobs".

On the npm registry, a release is staged: a maintainer approves each package with 2FA (`npm stage list`, then
`npm stage approve <stage-id>`, or on npmjs.com), and it then becomes `latest`. Actions → **Release · dist-tag** adds,
moves or removes a dist-tag of both npm packages there, for example to put `latest` back on an earlier version.

## License

[Apache License 2.0](LICENSE). The challenge format is ALTCHA's, used under the MIT License: see [NOTICE](NOTICE).
