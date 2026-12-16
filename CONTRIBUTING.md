# Contributing

## Branches

One long-lived branch, `master`. Work happens on a short branch named `<type>/<short-description>` (for example
`feat/jdbc-store`) and merges into `master` through a pull request once CI passes. Releases are cut from `master` by a
release pull request; nothing is pushed to `master` directly.

## Commits

[Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`, …): release notes are generated
from them. A breaking change needs `!` after the type and a `BREAKING CHANGE:` footer.

Every commit is signed off (`git commit -s`), certifying the
[Developer Certificate of Origin](https://developercertificate.org).

## Changing the protocol

Change [`protocol/README.md`](protocol/README.md) and its test cases first, then every implementation, in the same
pull request: the Java and TypeScript tests both run the shared cases.

## What belongs here

Nothing specific to one product or company: no brand, colors, copy, internal links or real data. Texts and theming
come from the application using the packages.

## Building

```bash
./mvnw verify
(cd typescript && npm ci && npm run build)
```
