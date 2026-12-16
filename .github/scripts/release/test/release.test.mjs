// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { parseCommit, readCommits, relevantCommits } from '../conventional.mjs';
import { compareVersions, nextSnapshot, nextVersion, renderNotes, repositoryUrl } from '../release.mjs';

const commit = (subject, body = '', pr) => parseCommit({ sha: 'a'.repeat(40), subject, body }, pr);

describe('parseCommit', () => {
  it('reads type, scope and description', () => {
    const c = commit('feat(blog): add rich text posts');
    assert.equal(c.type, 'feat');
    assert.equal(c.scope, 'blog');
    assert.equal(c.description, 'add rich text posts');
    assert.equal(c.breaking, false);
  });

  it('takes the pull request number of a squash merge from the subject', () => {
    const c = commit('fix: reject expired tokens (#42)');
    assert.equal(c.pr, 42);
    assert.equal(c.description, 'reject expired tokens');
  });

  it('marks a change breaking from the bang or from the footer', () => {
    assert.equal(commit('feat!: drop v1').breaking, true);
    const footer = commit('feat: move files', 'Why.\n\nBREAKING CHANGE: GET /files is\nremoved.\n\nRefs #1');
    assert.equal(footer.breaking, true);
    assert.equal(footer.breakingNote, 'GET /files is removed.');
  });

  it('keeps a subject that is not a Conventional Commit, typeless', () => {
    const c = commit('Update README');
    assert.equal(c.conventional, false);
    assert.equal(c.type, undefined);
  });
});

describe('relevantCommits', () => {
  it('drops release bumps and a commit reverted in the same range', () => {
    const kept = relevantCommits([
      commit('feat: a'),
      commit('feat: b'),
      commit('Revert "feat: b"'),
      commit('chore(release): bump version to 1.2.0'),
    ]);
    assert.deepEqual(kept.map((c) => c.subject), ['feat: a']);
  });

  it('keeps a revert of something released earlier', () => {
    const kept = relevantCommits([commit('revert: feat: shipped last month')]);
    assert.equal(kept.length, 1);
  });
});

describe('renderNotes', () => {
  it('puts breaking changes, features and fixes first, maintenance collapsed', () => {
    const notes = renderNotes([
      commit('fix(api): b', '', 2),
      commit('feat!: a', '', 1),
      commit('feat(ui): c', '', 3),
      commit('build(deps): bump x', '', 4),
    ]);
    assert.match(notes, /### ⚠️ Breaking Changes\n\n- a \(#1\)/);
    assert.match(notes, /### ✨ New Features\n\n- \*\*ui:\*\* c \(#3\)/);
    assert.match(notes, /### 🐛 Bug Fixes\n\n- \*\*api:\*\* b \(#2\)/);
    assert.match(notes, /<summary>🔧 Maintenance \(1\)<\/summary>[\s\S]*`build` \*\*deps:\*\* bump x \(#4\)/);
  });

  it('lists a change brought by several commits once, with every reference', () => {
    const notes = renderNotes([commit('fix: same', '', 1), commit('fix: same', '', 2)]);
    assert.match(notes, /- same \(#1, #2\)/);
  });

  it('links pull requests and commits when the repository is known', () => {
    const repoUrl = 'https://github.com/example/project';
    const notes = renderNotes([commit('fix: a', '', 12), commit('feat: b')], { repoUrl });
    assert.match(notes, /- a \(\[#12\]\(https:\/\/github\.com\/example\/project\/pull\/12\)\)/);
    assert.match(notes, new RegExp(`- b \\(\\[aaaaaaa\\]\\(${repoUrl}/commit/${'a'.repeat(40)}\\)\\)`));
  });

  it('finds the repository from Actions, else from the origin remote', () => {
    assert.equal(
      repositoryUrl({ env: { GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'example/site' } }),
      'https://github.com/example/site',
    );
  });

  it('says so when nothing is user-visible, and can hide maintenance', () => {
    const notes = renderNotes([commit('ci: faster')], { maintenance: 'hidden' });
    assert.equal(notes.trim(), '_No user-visible changes in this release._');
  });
});

describe('nextVersion', () => {
  const today = new Date('2026-10-29T00:00:00Z');

  it('counts CalVer releases within the month, from 0 in a new one', () => {
    assert.equal(nextVersion({ scheme: 'calver', latest: '2026.10.4', today }), '2026.10.5');
    assert.equal(nextVersion({ scheme: 'calver', latest: '2026.9.3', today }), '2026.10.0');
    assert.equal(nextVersion({ scheme: 'calver', latest: '', today }), '2026.10.0');
  });

  it('follows the commits in SemVer', () => {
    const run = (latest, ...subjects) =>
      nextVersion({ scheme: 'semver', latest, commits: subjects.map((s) => commit(s)) });
    assert.equal(run('1.4.2', 'fix: x'), '1.4.3');
    assert.equal(run('1.4.2', 'fix: x', 'feat: y'), '1.5.0');
    assert.equal(run('1.4.2', 'feat!: y'), '2.0.0');
    assert.equal(run('0.3.1', 'feat: y'), '0.3.2');
    assert.equal(run('0.3.1', 'feat!: y'), '0.4.0');
    assert.equal(run('', 'feat: y'), '0.1.0');
  });

  it('compares versions numerically', () => {
    assert.ok(compareVersions('2026.10.10', '2026.10.9') > 0);
    assert.ok(compareVersions('v1.0.0', '1.0.0') === 0);
  });
});

describe('nextSnapshot', () => {
  it('is the next patch, as a snapshot', () => {
    assert.equal(nextSnapshot('0.1.0'), '0.1.1-SNAPSHOT');
    assert.equal(nextSnapshot('1.9.9'), '1.9.10-SNAPSHOT');
    assert.equal(nextSnapshot('2026.12.0'), '2026.12.1-SNAPSHOT');
  });

  it('refuses anything but a release version', () => {
    for (const version of ['v0.1.0', '0.1.0-SNAPSHOT', '0.1', '']) {
      assert.throws(() => nextSnapshot(version), /not a release version/);
    }
  });
});

describe('readCommits', () => {
  let dir;
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  const change = (file, message) => {
    writeFileSync(join(dir, file), message);
    git('add', file);
    git('commit', '-q', '-m', message);
  };

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'release-notes-'));
    git('init', '-q', '-b', 'master');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'user.name', 'Test');
    change('a', 'chore: initial');
    git('tag', 'v1.0.0');
    git('switch', '-q', '-c', 'feat/x');
    change('b', 'feat(x): add x');
    change('c', 'test(x): cover x');
    git('switch', '-q', 'master');
    git('merge', '-q', '--no-ff', 'feat/x', '-m', 'Merge pull request #7 from example/feat/x');
    change('d', 'fix: direct push (#8)');
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  it('attributes merged commits to their pull request and skips the merge itself', () => {
    const commits = readCommits('v1.0.0..HEAD', { cwd: dir });
    assert.deepEqual(
      commits.map((c) => [c.subject, c.pr]),
      [['feat(x): add x', 7], ['test(x): cover x', 7], ['fix: direct push', 8]],
    );
  });
});
