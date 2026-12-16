---
name: protocol-change
description: Change the hashtoll protocol (challenge or answer format, signature, checks, their order, limits) and carry it through the shared test cases and every implementation. Use when a change touches protocol/README.md or protocol/test-cases/, when an implementation must behave differently on the wire, or when Java and TypeScript disagree on a case.
---

# Changing the protocol

`protocol/README.md` is the contract. The cases in `protocol/test-cases/` settle what it leaves unclear, and every
implementation runs them. A change lands in one pull request, in this order.

## 1. The text

Edit `protocol/README.md` first. Say what changes on the wire and in the checks: their order is part of the protocol
(shape → algorithm → signature → expiry → minimum time → derived key → reuse). The refusal stays one refusal: the text
never lets a caller tell which check failed.

If the change is incompatible with what a released version accepts or sends, it is a breaking change: `!` after the
commit type and a `BREAKING CHANGE:` footer (see the `commit` skill).

## 2. The cases

Change `protocol/generate.mjs` to match the text: it uses only Node's own `crypto`, never an implementation under test,
and fixed inputs (published test key, nonces, salts, clock). Then:

```bash
node protocol/generate.mjs
git status protocol/test-cases
```

Commit the generated cases with the generator. Never edit a case by hand: CI ("Protocol test cases") regenerates
them and fails when the committed ones differ. Add a case for every new check or boundary, and describe it in
`protocol/test-cases/README.md`.

## 3. Every implementation

| Package | Code | Runs the cases in |
| --- | --- | --- |
| Java core | `java/core/src/main/java/com/drmaroc/hashtoll/` | `ProtocolCasesTest`, `AnswersTest` |
| Test solver | `java/test/src/main/java/com/drmaroc/hashtoll/test/` | `HashtollSolverTest` |
| Spring Boot starter | `java/spring-boot-starter/` | `TestAnswers` |
| TypeScript core | `typescript/core/src/` | `test/protocol.test.ts`, `test/client.test.ts` |
| Browser tests | `java/e2e-server`, `typescript/e2e` | Playwright |

The Java core stays JDK only. Compare secrets and derived keys with `MessageDigest.isEqual`.

## 4. Check

```bash
./mvnw verify
(cd typescript && npm ci && npm run build && npm test)
./mvnw -pl java/e2e-server -am package -DskipTests && (cd typescript && npm run e2e)
```

Then update the docs a reader would hit: `README.md`, the package READMEs and `website/docs/` (not
`website/versioned_docs/`, which describe released versions).
