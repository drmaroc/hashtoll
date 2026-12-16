#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0

/**
 * Release helper of this repository's release workflows.
 *
 *   release.mjs notes        --range=<a..b> [--maintenance=collapsed|hidden] [--repo-url=https://github.com/o/r]
 *   release.mjs next-version --scheme=calver|semver --range=<a..b> [--latest=1.2.3] [--today=YYYY-MM-DD]
 *   release.mjs latest-tag
 *   release.mjs check-version --version=<v> [--latest=<v>]
 *   release.mjs next-snapshot --version=<v>
 *
 * Notes list what users notice — breaking changes, features, fixes — and keep
 * the rest in a collapsed Maintenance block, so nothing disappears silently.
 * The types are those of Conventional Commits (https://www.conventionalcommits.org).
 */
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs, readCommits, relevantCommits, USER_VISIBLE_TYPES } from './conventional.mjs';

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

const SECTIONS = [
  { title: '⚠️ Breaking Changes', matches: (c) => c.breaking },
  { title: '✨ New Features', matches: (c) => !c.breaking && c.type === 'feat' },
  { title: '🐛 Bug Fixes', matches: (c) => !c.breaking && c.type === 'fix' },
];

/**
 * `repoUrl` (https://github.com/owner/repo) turns each reference into a link.
 * A release body does not auto-link a bare SHA the way a comment does.
 */
export function renderNotes(commits, { maintenance = 'collapsed', repoUrl } = {}) {
  const relevant = dedupe(relevantCommits(commits), repoUrl);
  const lines = [];

  for (const [index, section] of SECTIONS.entries()) {
    const matching = sortByScope(relevant.filter(section.matches));
    if (matching.length === 0) continue;
    lines.push(`### ${section.title}`, '');
    for (const commit of matching) {
      lines.push(`- ${renderCommit(commit)}`);
      // The footer explains what to do about the break; it belongs under it.
      if (index === 0 && commit.breakingNote) {
        lines.push(`  ${commit.breakingNote}`);
      }
    }
    lines.push('');
  }

  if (lines.length === 0) {
    lines.push('_No user-visible changes in this release._', '');
  }

  const others = relevant.filter((c) => !c.breaking && !USER_VISIBLE_TYPES.has(c.type));
  if (maintenance !== 'hidden' && others.length > 0) {
    lines.push(`<details><summary>🔧 Maintenance (${others.length})</summary>`, '');
    for (const commit of sortByScope(others)) {
      const label = commit.conventional ? `\`${commit.type}\` ` : '';
      lines.push(`- ${label}${renderCommit(commit)}`);
    }
    lines.push('', '</details>', '');
  }

  return lines.join('\n');
}

function renderCommit({ scope, description, refs }) {
  const prefix = scope ? `**${scope}:** ` : '';
  return `${prefix}${description} (${refs.join(', ')})`;
}

function renderRef({ pr, sha }, repoUrl) {
  const label = pr ? `#${pr}` : sha.slice(0, 7);
  if (!repoUrl) return label;
  return pr ? `[${label}](${repoUrl}/pull/${pr})` : `[${label}](${repoUrl}/commit/${sha})`;
}

/** https://github.com/owner/repo from Actions' environment, else from the origin remote; undefined if neither. */
export function repositoryUrl({ env = process.env, cwd } = {}) {
  if (env.GITHUB_REPOSITORY) {
    return `${env.GITHUB_SERVER_URL || 'https://github.com'}/${env.GITHUB_REPOSITORY}`;
  }
  try {
    const remote = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd, encoding: 'utf8' }).trim();
    const match = remote.match(/github\.com[:/](?<path>[^/]+\/[^/]+?)(?:\.git)?$/);
    return match ? `https://github.com/${match.groups.path}` : undefined;
  } catch {
    return undefined;
  }
}

/** One line per change: the same subject brought by several commits lists every ref once. */
function dedupe(commits, repoUrl) {
  const byKey = new Map();
  for (const commit of commits) {
    const key = `${commit.type}|${commit.scope ?? ''}|${commit.description}|${commit.breaking}`;
    const ref = renderRef(commit, repoUrl);
    const existing = byKey.get(key);
    if (existing) {
      if (!existing.refs.includes(ref)) existing.refs.push(ref);
      existing.breakingNote ??= commit.breakingNote;
    } else {
      byKey.set(key, { ...commit, refs: [ref] });
    }
  }
  return [...byKey.values()];
}

/** Unscoped first, then by scope; commit order kept inside a scope. */
function sortByScope(commits) {
  return commits
    .map((commit, index) => ({ commit, index }))
    .sort((a, b) => (a.commit.scope ?? '').localeCompare(b.commit.scope ?? '') || a.index - b.index)
    .map(({ commit }) => commit);
}

export function parseVersion(text) {
  const match = String(text ?? '').trim().replace(/^v/, '').match(VERSION);
  return match ? match.slice(1).map(Number) : null;
}

export function compareVersions(a, b) {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] - y[i];
  }
  return 0;
}

/**
 * CalVer is YEAR.MONTH.N, N counting from 0 within the month. SemVer follows the
 * commits; below 1.0 a breaking change bumps the minor and a feature the patch,
 * as release-please did with bump-minor-pre-major and bump-patch-for-minor-pre-major.
 */
export function nextVersion({ scheme, latest, commits, today = new Date() }) {
  const current = parseVersion(latest);

  if (scheme === 'calver') {
    const year = today.getUTCFullYear();
    const month = today.getUTCMonth() + 1;
    if (current && current[0] === year && current[1] === month) {
      return `${year}.${month}.${current[2] + 1}`;
    }
    return `${year}.${month}.0`;
  }

  if (scheme === 'semver') {
    if (!current) return '0.1.0';
    const [major, minor, patch] = current;
    const relevant = relevantCommits(commits);
    const breaking = relevant.some((c) => c.breaking);
    const feature = relevant.some((c) => c.type === 'feat');
    if (major === 0) {
      return breaking ? `0.${minor + 1}.0` : `0.${minor}.${patch + 1}`;
    }
    if (breaking) return `${major + 1}.0.0`;
    if (feature) return `${major}.${minor + 1}.0`;
    return `${major}.${minor}.${patch + 1}`;
  }

  throw new Error(`Unknown version scheme '${scheme}' (expected calver or semver).`);
}

/**
 * The development version that follows a release: the next patch, as a Maven snapshot. Whatever the next release
 * turns out to be, it is computed from the commits then; this only keeps builds after a release from carrying its
 * version.
 */
export function nextSnapshot(version) {
  const current = parseVersion(version);
  if (!current || /^v/.test(version)) {
    throw new Error(`'${version}' is not a release version (expected X.Y.Z).`);
  }
  const [major, minor, patch] = current;
  return `${major}.${minor}.${patch + 1}-SNAPSHOT`;
}

/** The highest vX.Y.Z tag in the repository, prereleases left out; empty when there is none. */
export function latestTag({ cwd } = {}) {
  const tags = execFileSync('git', ['tag', '--list', 'v[0-9]*'], { cwd, encoding: 'utf8' })
    .split('\n')
    .filter((tag) => parseVersion(tag));
  return tags.sort((a, b) => compareVersions(b, a))[0] ?? '';
}

function main([command, ...argv]) {
  const options = parseArgs(argv);
  const need = (name) => {
    if (!options[name]) throw new Error(`Missing --${name}.`);
    return options[name];
  };

  switch (command) {
    case 'notes':
      return renderNotes(readCommits(need('range')), {
        maintenance: options.maintenance,
        repoUrl: options['repo-url'] ?? repositoryUrl(),
      });
    case 'next-version':
      return `${nextVersion({
        scheme: need('scheme'),
        latest: options.latest,
        commits: options.scheme === 'semver' ? readCommits(need('range')) : [],
        today: options.today ? new Date(`${options.today}T00:00:00Z`) : new Date(),
      })}\n`;
    case 'latest-tag':
      return `${latestTag()}\n`;
    case 'check-version': {
      const version = need('version');
      if (!parseVersion(version) || /^v/.test(version)) {
        throw new Error(`'${version}' is not a release version (expected X.Y.Z, e.g. 2026.10.0 or 1.4.2).`);
      }
      if (options.latest && compareVersions(version, options.latest) <= 0) {
        throw new Error(`${version} is not after the latest release ${options.latest.replace(/^v/, '')}.`);
      }
      return '';
    }
    case 'next-snapshot':
      return `${nextSnapshot(need('version'))}\n`;
    default:
      throw new Error(`Unknown command '${command}' (notes, next-version, latest-tag, check-version, next-snapshot).`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.stdout.write(main(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write(`::error::${error.message}\n`);
    process.exit(1);
  }
}
