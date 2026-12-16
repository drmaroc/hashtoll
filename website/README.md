# hashtoll website

The documentation site, built with [Docusaurus](https://docusaurus.io) and deployed to GitHub Pages from `master` by
`.github/workflows/pages.yml`.

```bash
npm ci
npm start          # http://localhost:3000/hashtoll/, reloads on change
npm run build      # fails on a broken link or anchor
npm run typecheck
```

Node 22 or later.

## Where the pages come from

- `docs/intro.md`, `getting-started.md`, `spring-boot.md` and `java.md` are written here.
- `docs/protocol.md`, `browser.md`, `react.md` and `security.md` are copied from `protocol/README.md`, the browser
  packages' READMEs and `SECURITY.md` by `scripts/sync-docs.mjs`, before every `start` and `build`. They are
  git-ignored: edit the originals.
- The logo and favicon are the repository's, in `../assets`.
- The Javadoc is generated and copied into `static/api/java` by the Pages workflow only; locally, its links lead
  nowhere.

## Search

[`@easyops-cn/docusaurus-search-local`](https://github.com/easyops-cn/docusaurus-search-local) builds the search
index with the site; searches run in the browser, with no outside service. The index covers the docs and pages, not
the Javadoc. It is built by `npm run build` only: `npm start` has no search results.

## Versions

One docs version per released minor: releasing 1.2.0 cuts `1.2`, and 1.2.1 replaces it. The release workflow cuts it
from the release tag with `scripts/version-docs.mjs` and adds it to the pull request that opens the next development
version, so it is published when that is merged. The copies land in `versioned_docs/`, `versioned_sidebars/` and
`versions.json`, which are committed: fix a released page there, and the current one in `docs/` (or in its original,
for a copied page). Until the first version is cut, the site shows `master`; afterwards it shows the latest version
by default, and `master` as **Next** (`/docs/next`), with a version menu in the navigation bar.

```bash
node scripts/version-docs.mjs 1.2.0   # by hand, if a release missed it
```

The Javadoc is `master`'s only, for every version.

## Another host

The site is built for `https://drmaroc.github.io/hashtoll/`. To build it for another host, set `SITE_URL` and
`BASE_URL`:

```bash
SITE_URL=https://docs.example.com BASE_URL=/hashtoll/ npm run build
```

## Dependencies

`overrides` in `package.json` raise packages that Docusaurus 3.10 pins at versions with known vulnerabilities
(`css-what`, `serialize-javascript`, `tinypool`, `uuid`, `websocket-driver`), all used at build time or by the
development server. Remove each when Docusaurus depends on a fixed version itself; `npm audit` must stay clean.
