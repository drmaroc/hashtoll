// SPDX-License-Identifier: Apache-2.0

/**
 * Reads the Conventional Commits of a git range and decides what a release is
 * made of. Shared by the release notes and the next-version suggestion, so the
 * two can never disagree on what counts as a feature or a breaking change.
 */
import { execFileSync } from 'node:child_process';

const SUBJECT =
  /^(?<type>[a-zA-Z]+)(?:\((?<scope>[^)]+)\))?(?<bang>!)?:\s*(?<description>.+)$/;
const SQUASH_PR = /\s*\(#(?<pr>\d+)\)\s*$/;
const MERGED_PR = /^Merge pull request #(?<pr>\d+)\b/;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE:[ \t]*(?<text>[\s\S]*?)(?:\n[ \t]*\n|(?![\s\S]))/m;
const REVERT = /^(?:Revert "(?<quoted>.+)"|revert(?:\([^)]*\))?:\s*(?<plain>.+))$/;

/** Commits the release workflow itself makes; never part of a release's story. */
const RELEASE_COMMIT = /^chore\(release\):/;

export const USER_VISIBLE_TYPES = new Set(['feat', 'fix']);

/** Every non-merge commit in `range`, oldest first, with the pull request it came in by. */
export function readCommits(range, { cwd } = {}) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

  const raw = git('log', '--reverse', '--format=%H%x1f%P%x1f%s%x1f%b%x1e', range);
  const entries = raw
    .split('\x1e')
    .map((entry) => entry.replace(/^\n/, ''))
    .filter(Boolean)
    .map((entry) => {
      const [sha, parents, subject, body = ''] = entry.split('\x1f');
      return { sha, parents: parents.split(' ').filter(Boolean), subject, body: body.trim() };
    });

  // A merge commit says which pull request brought in the commits on its second parent.
  const prOf = new Map();
  for (const merge of entries.filter((e) => e.parents.length > 1)) {
    const pr = merge.subject.match(MERGED_PR)?.groups.pr;
    if (!pr) continue;
    const brought = git('rev-list', `${merge.parents[0]}..${merge.parents[1]}`).split('\n').filter(Boolean);
    for (const sha of brought) {
      if (!prOf.has(sha)) prOf.set(sha, Number(pr));
    }
  }

  return entries
    .filter((e) => e.parents.length <= 1)
    .map((e) => parseCommit(e, prOf.get(e.sha)));
}

/** One commit as the notes see it. Exported for tests. */
export function parseCommit({ sha, subject, body = '' }, mergedPr) {
  let pr = mergedPr;
  let text = subject.trim();

  const squash = text.match(SQUASH_PR);
  if (squash) {
    pr ??= Number(squash.groups.pr);
    text = text.slice(0, squash.index);
  }

  const groups = text.match(SUBJECT)?.groups;
  const footer = body.match(BREAKING_FOOTER)?.groups.text.trim().replace(/\s*\n\s*/g, ' ');

  return {
    sha,
    pr,
    subject: text,
    conventional: Boolean(groups),
    type: groups?.type.toLowerCase(),
    scope: groups?.scope,
    description: groups?.description ?? text,
    breaking: Boolean(groups?.bang) || Boolean(footer),
    breakingNote: footer || undefined,
    release: RELEASE_COMMIT.test(text),
  };
}

/**
 * Drops release bumps, and pairs of a commit and its revert when both are in
 * the range: a feature added and taken out again never shipped.
 */
export function relevantCommits(commits) {
  const kept = commits.filter((c) => !c.release);
  const dropped = new Set();

  for (const revert of kept) {
    const target = revert.subject.match(REVERT)?.groups;
    const original = target && (target.quoted ?? target.plain);
    if (!original) continue;
    const match = kept.find((c) => c !== revert && !dropped.has(c) && c.subject === original);
    if (match) {
      dropped.add(match);
      dropped.add(revert);
    }
  }

  return kept.filter((c) => !dropped.has(c));
}

export function parseArgs(argv) {
  const options = {};
  for (const arg of argv) {
    const match = arg.match(/^--([^=]+)(?:=(.*))?$/);
    if (match) options[match[1]] = match[2] ?? 'true';
  }
  return options;
}
