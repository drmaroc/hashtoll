// SPDX-License-Identifier: Apache-2.0

/**
 * Cuts the docs version of a release: one version per minor, so 1.2.0 cuts "1.2" and 1.2.1 replaces it. The copy is
 * taken from the docs as they are now, with the repository's documents synced at the release tag (`v<version>`), and
 * lands in versioned_docs/, versioned_sidebars/ and versions.json, which are committed. A replaced minor keeps its
 * place in versions.json, so a patch of an older line does not become the default version.
 *
 *   node scripts/version-docs.mjs 1.2.0
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');

const release = process.argv[2] ?? '';
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(release);
if (!match) {
  console.error(`Usage: node scripts/version-docs.mjs <X.Y.Z>, not ${JSON.stringify(release)}`);
  process.exit(2);
}
const minor = `${match[1]}.${match[2]}`;

const versionsFile = join(site, 'versions.json');
const before = existsSync(versionsFile) ? JSON.parse(readFileSync(versionsFile, 'utf8')) : [];
const place = before.indexOf(minor);
if (place >= 0) {
  rmSync(join(site, 'versioned_docs', `version-${minor}`), { recursive: true, force: true });
  rmSync(join(site, 'versioned_sidebars', `version-${minor}-sidebars.json`), { force: true });
  writeFileSync(versionsFile, `${JSON.stringify(before.filter((v) => v !== minor), null, 2)}\n`);
}

const run = (args, env = {}) =>
  execFileSync(process.execPath, args, { cwd: site, stdio: 'inherit', env: { ...process.env, ...env } });
run([join(site, 'scripts', 'sync-docs.mjs')], { DOCS_REF: `v${release}` });
run([join(site, 'node_modules', '@docusaurus', 'core', 'bin', 'docusaurus.mjs'), 'docs:version', minor]);
// The cut copy shows the release it documents in its install snippets.
run([join(site, 'scripts', 'install-version.mjs'), release, join(site, 'versioned_docs', `version-${minor}`, 'getting-started.md')]);
// Leave the working copy's synced documents pointing at master again.
run([join(site, 'scripts', 'sync-docs.mjs')]);

if (place >= 0) {
  // docs:version put the minor first; put it back where it was.
  const after = before.slice();
  after[place] = minor;
  writeFileSync(versionsFile, `${JSON.stringify(after, null, 2)}\n`);
}
console.log(`Docs version ${minor} cut from ${release}${place >= 0 ? ' (replaced)' : ''}.`);
