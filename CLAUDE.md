# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

hashtoll: a self-hosted proof of work that refuses automated form submissions. One repository, one version, several
packages: a plain Java core, a Spring Boot starter, a solver for tests, a TypeScript core, a React component and an
Angular component. The protocol in `protocol/README.md` is the contract between them; its test cases in
`protocol/test-cases/` are run by every implementation.

The repository is built to be made public: Apache-2.0, and nothing specific to one product or company — no brand,
internal links, issue numbers of other repositories, secrets or real data, in code, tests, docs or commit messages.

## Build & Run Commands

```bash
./mvnw verify                                   # Java packages
./mvnw -pl java/core test -Dtest=SomeTests      # one test class
(cd typescript && npm ci && npm run build && npm test)   # browser packages
./mvnw -pl java/e2e-server -am package -DskipTests && (cd typescript && npm run e2e)   # browser tests (Playwright)
```

## Rules

- Change the protocol and its test cases first, then every implementation, in the same pull request.
- The core uses only the JDK (SHA-256, HMAC, `MessageDigest.isEqual` for constant-time comparison). Add no
  dependency to it.
- One refusal for every failed check: never tell the caller which check failed, in a response or a log line.
- Log counts and outcomes only, never a form's content, an address or an answer.
- Every source file starts with the Apache-2.0 SPDX header (`SPDX-License-Identifier: Apache-2.0`).
- One branch, `master`: branch from it, merge back through a pull request; never push to it directly.
- Conventional Commits, signed off (`git commit -s`).

## Claude Code setup

Shared through `.claude/` (personal settings go in `.claude/settings.local.json` and `CLAUDE.local.md`, both
git-ignored):

- Skills: `protocol-change` (protocol, cases, then every implementation), `release` (prepare, publish, resume,
  dist-tags), `commit` (branch, Conventional Commits, sign-off).
- Agents, read-only: `code-reviewer` (bugs and the rules above) and `security-reviewer` (checks, limits, workflows).
- `settings.json`: build and test commands allowed without a prompt; secret files, publishing and force-pushes denied.
