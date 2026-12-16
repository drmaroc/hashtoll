---
name: release
description: Explain, start, follow or resume a hashtoll release (Release · prepare, the release pull request, Release · publish, the next-snapshot pull request, npm dist-tags). Use when asked to release, when a publish job failed, when a package is missing from a registry, or when the version on master looks wrong.
---

# Releasing

Every package (Java parent, core, starter; npm core and components) is released at one version: the parent pom's
`${revision}`. A maintainer runs and approves each step. An agent explains, checks and fixes workflows, but never
publishes, tags, pushes to `master` or moves a dist-tag itself.

## The steps

1. **Release · prepare** (`.github/workflows/release-prepare.yml`), run by hand from `master`. It derives the version
   from the Conventional Commits since the last tag (below 1.0: breaking → minor, anything else → patch), or takes the
   one given, and opens the release pull request from `release/v<version>`. Running it again refreshes the notes.
2. **The release pull request**: CI must pass; read the notes, then merge it.
3. **Release · publish** (`.github/workflows/release-publish.yml`) runs on that merge: tag and GitHub release, then one
   job per registry: Maven Central (signed), GitHub Packages (Java), npm registry (staged, through trusted publishing
   with provenance), GitHub Packages (npm).
4. **npm approval**: the npm packages are staged, not public. A maintainer approves each with 2FA
   (`npm stage list`, `npm stage approve <id>`, or on npmjs.com).
5. **Next snapshot**: once everything is out, a pull request sets `master` to the next patch `-SNAPSHOT`. Merge it.

## When a job fails

- Find the failing job and its log: `gh run list --workflow release-publish.yml`, `gh run view <id> --log-failed`.
- The tag and release are kept; a registry that already holds a package at that version is skipped, so resuming is safe.
- **Re-run failed jobs** uses the workflow as it was at the release. To resume with a fixed workflow, merge the fix to
  `master`, then run **Release · publish** by hand on `master` with the release's tag (for example `v0.2.0`): a new
  run, not a re-run.
- Signing, registry tokens and trusted publishers are repository or organization settings a maintainer holds. Name
  the setting that seems wrong; never read, print or set a secret.

## Dist-tags

`.github/workflows/dist-tag.yml` adds, moves or removes an npm dist-tag (to put `latest` back on an earlier version,
for example). Run by hand; it changes the npm registry only.

## Scripts

The version and notes come from `.github/scripts/release/{conventional,release}.mjs`, tested with `node:test` in CI
("Release scripts"):

```bash
node --test ".github/scripts/release/test/*.test.mjs"
```
