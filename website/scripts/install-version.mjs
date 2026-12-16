// SPDX-License-Identifier: Apache-2.0

/**
 * Sets the version in the Maven install snippets (`<artifactId>hashtoll-…</artifactId>` followed by `<version>`) of the
 * given Markdown files. Run when a release is published: on the docs version it cuts, and on the README and current
 * docs in the next-snapshot pull request, so every page shows the version it documents. Fails when a file holds no
 * snippet, so a moved or renamed snippet is noticed.
 *
 *   node scripts/install-version.mjs 1.2.0 ../README.md docs/getting-started.md
 */

import { readFileSync, writeFileSync } from 'node:fs';

const snippet = /(<artifactId>hashtoll-[a-z-]+<\/artifactId>[^\n]*\n[ \t]*<version>)[^<]*(<\/version>)/g;

const [version, ...files] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version ?? '') || files.length === 0) {
  console.error('Usage: node scripts/install-version.mjs <X.Y.Z> <file.md>...');
  process.exit(2);
}
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  if (!snippet.test(text)) {
    console.error(`${file}: no Maven install snippet found.`);
    process.exit(1);
  }
  snippet.lastIndex = 0;
  writeFileSync(file, text.replace(snippet, `$1${version}$2`));
}
