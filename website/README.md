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
