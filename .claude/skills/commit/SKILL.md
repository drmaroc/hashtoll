---
name: commit
description: Branch, commit and open a pull request the way hashtoll does it (one master branch, Conventional Commits that feed the release notes, DCO sign-off). Use when the user asks to commit, to create a branch or to open a pull request, or when a message needs to be fixed.
---

# Committing

Commit, push or open a pull request only when the user asks.

## Branch

One long-lived branch, `master`. Work on `<type>/<short-description>` (for example `feat/jdbc-store`), branched from an
up-to-date `master`, merged back through a pull request once "CI passed" is green. Never push to `master`, never
force-push it.

## Message

[Conventional Commits](https://www.conventionalcommits.org): the release notes and the next version are computed from
them, so the type matters.

| Type | For | In the notes |
| --- | --- | --- |
| `feat` | a new capability of a package | New Features |
| `fix` | a bug a user of a package could hit | Bug Fixes |
| `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore` | everything else | collapsed under maintenance |

Any type with `!` lands under Breaking Changes. Below 1.0, a breaking change bumps the minor and anything else the
patch.

- Scope is optional; use the package when it helps: `feat(react): …`, `fix(starter): …`, `ci(release): …`.
- Subject in the imperative, lower case, no final period, about 72 characters at most.
- Body: why, not what the diff already shows.
- Breaking change: `!` after the type (`feat(core)!: …`) and a `BREAKING CHANGE: <what to do>` footer.

## Sign-off

Every commit is signed off for the [Developer Certificate of Origin](https://developercertificate.org):

```bash
git commit -s
```

## Before committing

- Stage files by name; check `git status` for files that must not go in (build output, local settings, anything that
  looks like a secret).
- Every new source file starts with `SPDX-License-Identifier: Apache-2.0`.
- Nothing specific to one product or company: no brand, internal links, issue numbers of other repositories or real
  data, in code, tests, docs or the message.
