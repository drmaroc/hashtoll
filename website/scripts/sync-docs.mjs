// SPDX-License-Identifier: Apache-2.0

/**
 * Copies the documents that live next to the code into the site, so each is written once: the protocol, the npm
 * packages' READMEs and the security policy. Each gets front matter, loses its title (the page has one) and its
 * license section (the site has one) and what is marked for the package page only (badges, links to the site), and has
 * its links rewritten: to the matching page when the site has one, else to the file on GitHub, at master or at DOCS_REF
 * (a release tag, when a docs version is cut). Links to the site's pages and to files on GitHub at master, which the
 * READMEs use so that they work on the npm registry too, are rewritten the same way. The copies are git-ignored; this
 * runs before `start` and `build`.
 *
 *   node scripts/sync-docs.mjs
 *   DOCS_REF=v1.2.0 node scripts/sync-docs.mjs
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(site, '..');
const ref = process.env.DOCS_REF || 'master';
if (!/^[\w.-]+$/.test(ref)) {
  throw new Error(`DOCS_REF must be a branch or tag name, not ${JSON.stringify(ref)}`);
}
const GITHUB = `https://github.com/drmaroc/hashtoll/blob/${ref}/`;
const GITHUB_TREE = `https://github.com/drmaroc/hashtoll/tree/${ref}/`;

/** Repository files the site has a page for, by path from the repository root. */
const PAGES = {
  'protocol/README.md': 'protocol.md',
  'typescript/server/README.md': 'javascript-server.md',
  'typescript/core/README.md': 'browser.md',
  'typescript/react/README.md': 'react.md',
  'typescript/angular/README.md': 'angular.md',
  'SECURITY.md': 'security.md',
};

/** Repository directories, linked as trees on GitHub. */
const DIRECTORIES = new Set(['protocol/test-cases']);

const SOURCES = [
  { from: 'protocol/README.md', title: 'Protocol', position: 9,
    description: 'The contract between a server and the browser: the challenge, the work and the checks.' },
  { from: 'typescript/server/README.md', title: 'JavaScript server', position: 5,
    description: 'The @drmaroc/hashtoll-server package: Next.js, Hono, Express, Fastify, and stores for used answers.' },
  { from: 'typescript/core/README.md', title: 'Browser, no framework', position: 6,
    description: 'The @drmaroc/hashtoll package: the widget in a plain form, or a request the page builds itself.' },
  { from: 'typescript/react/README.md', title: 'React', position: 7,
    description: 'The @drmaroc/hashtoll-react component for React and Next.js forms.' },
  { from: 'typescript/angular/README.md', title: 'Angular', position: 8,
    description: 'The @drmaroc/hashtoll-angular component for Angular forms, with server-side rendering.' },
  { from: 'SECURITY.md', title: 'Security', position: 10,
    description: 'What hashtoll protects against, what to set up around it, and how to report a vulnerability.' },
];

/** Absolute links the READMEs use, so that they work on the npm registry too. */
const SITE_PAGE = /^https:\/\/drmaroc\.github\.io\/hashtoll\/docs\/([\w-]+)(#.*)?$/;
const REPOSITORY_FILE = /^https:\/\/github\.com\/drmaroc\/hashtoll\/(?:blob|tree)\/master\/([^#]+)(#.*)?$/;

/** Marks what is for the package page only: `<!-- package-only -->` … `<!-- /package-only -->`. */
const PACKAGE_ONLY = /<!-- package-only -->[\s\S]*?<!-- \/package-only -->\n+/g;

/** The link target, as seen from the generated page. */
function rewrite(target, source) {
  const page = SITE_PAGE.exec(target);
  if (page) {
    return `./${page[1]}.md${page[2] ?? ''}`;
  }
  const inRepository = REPOSITORY_FILE.exec(target);
  if (inRepository) {
    return rewrite(`/${inRepository[1]}${inRepository[2] ?? ''}`, source);
  }
  if (/^[a-z]+:/i.test(target) || target.startsWith('#')) {
    return target;
  }
  const [path, anchor = ''] = target.split('#');
  const file = (path.startsWith('/') ? normalize(path.slice(1)) : normalize(join(dirname(source), path)))
    .replaceAll('\\', '/');
  const hash = anchor ? `#${anchor}` : '';
  if (PAGES[file]) {
    return `./${PAGES[file]}${hash}`;
  }
  return (DIRECTORIES.has(file) ? GITHUB_TREE : GITHUB) + file + hash;
}

function page({ from, title, position, description }) {
  let text = readFileSync(join(repo, from), 'utf8');
  text = text.replace(/^# .*\n+/, '');
  text = text.replace(PACKAGE_ONLY, '');
  text = text.replace(/\n## License\n[\s\S]*$/, '\n');
  text = text.replace(/\]\(([^)\s]+)\)/g, (_, target) => `](${rewrite(target, from)})`);
  const front = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    `sidebar_position: ${position}`,
    `custom_edit_url: ${GITHUB}${from}`,
    '---',
    '',
    `<!-- Generated from ${from} by scripts/sync-docs.mjs: edit that file, not this one. -->`,
    '',
  ].join('\n');
  return front + text;
}

const out = join(site, 'docs');
mkdirSync(out, { recursive: true });
for (const source of SOURCES) {
  const target = join(out, PAGES[source.from]);
  writeFileSync(target, page(source));
  console.log(`${source.from} → ${relative(site, target)}`);
}
