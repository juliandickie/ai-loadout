#!/usr/bin/env node
// Integration and regression test suite for scripts/sync-antigravity.mjs.
// Run with: node scripts/sync-antigravity.test.mjs

import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cleanOverlappingSkillsJson,
  detectKind,
  findClaudeCacheMatch,
  findLocalCodeCheckout,
  isInsideReal,
  loadClaudeCacheMap,
  normalizeRepoUrl,
  updatePluginsJson,
  validatePluginDir,
} from './sync-antigravity.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(__dirname, 'sync-antigravity.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-agy-test-'));

function git(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim();
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function makeGitRepo(dir, files, remoteUrl = null) {
  fs.mkdirSync(dir, { recursive: true });
  git(['init', '-b', 'main'], dir);
  for (const [rel, content] of Object.entries(files)) writeFile(path.join(dir, rel), content);
  git(['add', '.'], dir);
  git(['commit', '-m', 'init'], dir);
  if (remoteUrl) git(['remote', 'add', 'origin', remoteUrl], dir);
  return git(['rev-parse', 'HEAD'], dir);
}

try {
  // Unit checks: URL normalization (SCP + ssh:// with port + trailing slash)
  assert.strictEqual(
    normalizeRepoUrl('git@github.com:JulianDickie/AI-Loadout.git'),
    normalizeRepoUrl('https://github.com/juliandickie/ai-loadout/')
  );
  assert.strictEqual(
    normalizeRepoUrl('ssh://git@github.com:22/JulianDickie/AI-Loadout.git'),
    'github.com/juliandickie/ai-loadout'
  );

  // Unit check: validatePluginDir does not swallow stderr when stdout is an empty Buffer
  const fakeErr = Object.assign(new Error('exit 1'), { stdout: Buffer.alloc(0), stderr: Buffer.from('stderr failure details\n') });
  const valRes = validatePluginDir('/fake', () => { throw fakeErr; });
  assert.strictEqual(valRes.ok, false);
  assert.strictEqual(valRes.message, 'stderr failure details');

  // Unit check: isInsideReal blocks symlinks escaping base and allows ..foo directory names
  const realBase = path.join(tmp, 'containment-base');
  const outside = path.join(tmp, 'outside-secret');
  fs.mkdirSync(path.join(realBase, '..foo'), { recursive: true });
  fs.mkdirSync(outside, { recursive: true });
  fs.symlinkSync(outside, path.join(realBase, 'escape-link'));
  assert.strictEqual(isInsideReal(realBase, path.join(realBase, '..foo')), true);
  assert.strictEqual(isInsideReal(realBase, path.join(realBase, 'escape-link')), false);

  // Unit check: detectKind (.gemini-plugin + file check)
  const geminiPluginDir = path.join(tmp, 'gemini-kind');
  writeFile(path.join(geminiPluginDir, '.gemini-plugin/plugin.json'), '{"name":"g"}');
  assert.strictEqual(detectKind(geminiPluginDir), 'native');
  const dirNotFile = path.join(tmp, 'dir-not-file');
  fs.mkdirSync(path.join(dirNotFile, 'plugin.json'), { recursive: true });
  assert.strictEqual(detectKind(dirNotFile), 'none');

  // 1. Remote native repo (alpha) with internal relative symlink + force-moved floating tag
  const repoAlpha = path.join(tmp, 'remote-alpha');
  makeGitRepo(repoAlpha, {
    '.antigravity-plugin/plugin.json': JSON.stringify({ name: 'alpha', version: '1.0.0', description: 'Alpha plugin' }),
    'skills/alpha-skill/SKILL.md': '---\nname: alpha-skill\ndescription: Alpha skill\n---\n# Alpha\n',
  });
  git(['tag', 'v1'], repoAlpha);
  fs.mkdirSync(path.join(repoAlpha, '.agents/skills'), { recursive: true });
  fs.symlinkSync('../../skills/alpha-skill', path.join(repoAlpha, '.agents/skills/alpha-skill'));
  git(['add', '.agents/skills/alpha-skill'], repoAlpha);
  git(['commit', '-m', 'add relative symlink'], repoAlpha);
  const alphaSha2 = git(['rev-parse', 'HEAD'], repoAlpha);

  // 1b. Remote repo whose default branch will be renamed from main -> master (Item 6)
  const repoBranch = path.join(tmp, 'remote-branch');
  makeGitRepo(repoBranch, {
    '.antigravity-plugin/plugin.json': JSON.stringify({ name: 'branch-plug', version: '1.0.0', description: 'Branch test' }),
    'skills/branch-skill/SKILL.md': '---\nname: branch-skill\ndescription: Branch\n---\n# Branch\n',
  });

  // 2. Remote multi-commit repo with sibling git-subdir plugins + symlink-escaping subdir
  const repoMulti = path.join(tmp, 'remote-multi');
  const sha1 = makeGitRepo(repoMulti, {
    'plugins/beta/.antigravity-plugin/plugin.json': JSON.stringify({ name: 'beta', version: '1.0.0', description: 'Beta v1' }),
    'plugins/beta/skills/beta-skill/SKILL.md': '---\nname: beta-skill\ndescription: Beta\n---\n# Beta v1\n',
  });
  writeFile(path.join(repoMulti, 'plugins/beta2/.antigravity-plugin/plugin.json'), JSON.stringify({ name: 'beta2', version: '2.0.0', description: 'Beta2 v2' }));
  writeFile(path.join(repoMulti, 'plugins/beta2/skills/beta2-skill/SKILL.md'), '---\nname: beta2-skill\ndescription: Beta2\n---\n# Beta2\n');
  fs.symlinkSync(outside, path.join(repoMulti, 'plugins/escape-subdir'));
  git(['add', '.'], repoMulti);
  git(['commit', '-m', 'add beta2 and escape-subdir'], repoMulti);
  const sha2 = git(['rev-parse', 'HEAD'], repoMulti);

  // 3. Invalid native plugin (bad frontmatter triggers agy plugin validate error)
  const repoInvalid = path.join(tmp, 'remote-invalid');
  makeGitRepo(repoInvalid, {
    '.antigravity-plugin/plugin.json': JSON.stringify({ name: 'bad-plug', version: '1.0.0', description: 'Invalid' }),
    'agents/broken.md': '---\nname: broken\ndescription: Bad\ntools: Read, Bash\n---\nBody\n',
  });

  // 4. Local ~/code checks (remote URL, trailing-slash .git/, whitespace sha, multi-tag HEAD)
  const fakeCodeDir = path.join(tmp, 'code');
  const ownedUrl = 'https://github.com/example/owned-plugin.git/';
  const ownedRepoDir = path.join(fakeCodeDir, 'owned-plugin');
  const ownedSha = makeGitRepo(
    ownedRepoDir,
    {
      '.antigravity-plugin/plugin.json': JSON.stringify({ name: 'owned', version: '1.0.0', description: 'Owned' }),
      'skills/owned-skill/SKILL.md': '---\nname: owned-skill\ndescription: Owned\n---\n# Owned\n',
    },
    'git@github.com:example/owned-plugin.git'
  );
  git(['tag', 'v1.0.0'], ownedRepoDir);
  git(['tag', 'stable'], ownedRepoDir);
  writeFile(path.join(fakeCodeDir, 'Skills/notes.md'), '# Notes\n');
  makeGitRepo(
    path.join(fakeCodeDir, 'wrong-org'),
    { '.antigravity-plugin/plugin.json': JSON.stringify({ name: 'wrong-org', version: '1.0.0' }) },
    'https://github.com/other-org/wrong-org.git'
  );

  assert.strictEqual(findLocalCodeCheckout({ name: 'typesafe', source: { source: 'url', url: 'https://github.com/typesafe-ai/skills.git' } }, fakeCodeDir), null);
  assert.strictEqual(findLocalCodeCheckout({ name: 'wrong-org', source: { source: 'url', url: 'https://github.com/my-org/wrong-org.git' } }, fakeCodeDir), null);
  assert.strictEqual(findLocalCodeCheckout({ name: 'owned', source: { source: 'url', url: ownedUrl, sha: 'deadbeef' } }, fakeCodeDir), null);
  assert.strictEqual(findLocalCodeCheckout({ name: 'owned', source: { source: 'url', url: ownedUrl, sha: '   ', ref: 'other-branch' } }, fakeCodeDir), null);
  assert.strictEqual(findLocalCodeCheckout({ name: 'owned', source: { source: 'url', url: ownedUrl, ref: 'stable' } }, fakeCodeDir), fs.realpathSync.native(ownedRepoDir));
  assert.strictEqual(findLocalCodeCheckout({ name: 'owned', source: { source: 'url', url: ownedUrl, sha: ownedSha } }, fakeCodeDir), fs.realpathSync.native(ownedRepoDir));

  // 5. Claude cache checks (SHA check, list[1] fallback, cross-marketplace scope/lastUpdated sort, .in_use skip)
  const claudeOldProj = path.join(tmp, 'claude-cache', 'mp-a', 'cached-native', '0.9.0');
  const claudeNewUser = path.join(tmp, 'claude-cache', 'mp-b', 'cached-native', '1.0.0');
  writeFile(path.join(claudeOldProj, 'plugin.json'), JSON.stringify({ name: 'cached-native', version: '0.9.0', description: 'Old' }));
  writeFile(path.join(claudeNewUser, 'plugin.json'), JSON.stringify({ name: 'cached-native', version: '1.0.0', description: 'Cached' }));
  writeFile(path.join(claudeNewUser, 'skills/cached-skill/SKILL.md'), '---\nname: cached-skill\ndescription: Cached\n---\n# Cached\n');
  writeFile(path.join(claudeNewUser, '.in_use/12345'), 'pid');
  fs.mkdirSync(path.join(claudeNewUser, '.agents/skills'), { recursive: true });
  fs.symlinkSync('../../skills/cached-skill', path.join(claudeNewUser, '.agents/skills/cached-skill'));

  const claudeInstalledJson = path.join(tmp, 'installed_plugins.json');
  writeFile(claudeInstalledJson, JSON.stringify({
    version: 2,
    plugins: {
      'cached-native@mp-a': [
        { scope: 'project', installPath: claudeOldProj, gitCommitSha: 'aaaa11112222', lastUpdated: '2026-01-01T00:00:00Z' },
      ],
      'cached-native@mp-b': [
        { scope: 'user', installPath: path.join(tmp, 'missing-old-path'), gitCommitSha: '0000000' },
        { scope: 'user', installPath: claudeNewUser, gitCommitSha: 'aaaa11112222', lastUpdated: '2026-06-01T00:00:00Z' },
      ],
      'alpha@test-cat': [
        { scope: 'user', installPath: claudeNewUser, gitCommitSha: 'stale0000000' },
      ],
    },
  }));
  const cacheMap = loadClaudeCacheMap(claudeInstalledJson);
  assert.strictEqual(findClaudeCacheMatch(cacheMap, { name: 'cached-native', catalogName: 'other-mp', source: { sha: 'aaaa1111' } }), claudeNewUser);

  // 6. Local relative catalog plugin
  const catDir = path.join(tmp, 'catalog');
  writeFile(path.join(catDir, 'plugins/local-rel/plugin.json'), JSON.stringify({ name: 'local-rel', version: '1.0.0', description: 'Local rel' }));
  writeFile(path.join(catDir, 'plugins/local-rel/skills/rel-skill/SKILL.md'), '---\nname: rel-skill\ndescription: Rel\n---\n# Rel\n');

  writeFile(path.join(catDir, '.claude-plugin/marketplace.json'), JSON.stringify({
    name: 'test-cat',
    plugins: [
      { name: 'alpha', source: { source: 'url', url: repoAlpha, sha: alphaSha2 } },
      { name: 'beta', source: { source: 'git-subdir', url: repoMulti, path: 'plugins/beta', sha: sha1 } },
      { name: 'beta2', source: { source: 'git-subdir', url: repoMulti, path: 'plugins/beta2', sha: sha2 } },
      { name: 'escape-plug', source: { source: 'git-subdir', url: repoMulti, path: 'plugins/escape-subdir', sha: sha2 } },
      { name: 'owned', source: { source: 'url', url: ownedUrl } },
      { name: 'cached-native', source: { source: 'url', url: 'https://invalid.example/should-not-clone.git', sha: 'aaaa1111' } },
      { name: 'local-rel', source: './plugins/local-rel' },
      { name: 'bad-plug', source: { source: 'url', url: repoInvalid } },
      { name: 'unsafe-ref', source: { source: 'url', url: repoAlpha, ref: '--upload-pack=evil' } },
      { name: 'broken-repo', source: { source: 'url', url: path.join(tmp, 'no-such-repo') } },
      { name: 'bad-source', source: { source: 'mystery' } },
      { name: 'branch-plug', source: { source: 'url', url: repoBranch } },
      { name: 'clickup', source: { source: 'url', url: repoAlpha } },
    ],
  }));

  const targetDir = path.join(tmp, 'out-plugins');
  const cacheDir = path.join(tmp, 'cache');
  const pluginsJson = path.join(tmp, 'plugins.json');
  const skillsJson = path.join(tmp, 'skills.json');
  const syncCfg = path.join(tmp, 'sync.json');

  writeFile(path.join(targetDir, 'manual-keep/plugin.json'), JSON.stringify({ name: 'manual-keep' }));
  writeFile(skillsJson, JSON.stringify({
    entries: [
      { path: '~/.claude/skills', include_only: ['plain-writing'] },
      { path: '~/.claude/plugins/cache/test-cat/alpha/1.0.0/skills', include_only: ['alpha-skill'] },
      { path: '~/.claude/plugins/cache/test-cat/bad-plug/1.0.0/skills', include_only: ['bad-skill'] },
    ],
  }));

  // TEST 1: Config validation & CLI guardrails
  writeFile(syncCfg, JSON.stringify({ catalogs: [catDir], exclude: 'not-an-array', only: ['alpha'] }));
  assert.throws(() => execFileSync(process.execPath, [SCRIPT, '--config', syncCfg], { stdio: 'pipe' }), /must be an array/);
  writeFile(syncCfg, JSON.stringify({ catalogs: [catDir], targetDir: 123, only: ['alpha'] }));
  assert.throws(() => execFileSync(process.execPath, [SCRIPT, '--config', syncCfg], { stdio: 'pipe' }), /must be a non-empty string/);
  assert.throws(() => execFileSync(process.execPath, [SCRIPT, '--all', '--only', 'alpha'], { stdio: 'pipe' }), /Cannot combine --all with --only/);
  assert.throws(() => execFileSync(process.execPath, [SCRIPT, '--only', 'alpha'], { stdio: 'pipe', env: { ...process.env, GIT_TIMEOUT_MS: 'nope' } }), /Invalid GIT_TIMEOUT_MS/);

  // TEST 2: Full single-destination sync (all 6 valid plugins mirrored into targetDir, including ~/code owned-plugin)
  writeFile(syncCfg, JSON.stringify({
    catalogs: [catDir], targetDir, codeDir: fakeCodeDir, cacheDir,
    pluginsJsonPath: pluginsJson, skillsJsonPath: skillsJson, claudeInstalledPath: claudeInstalledJson,
    only: ['alpha', 'beta', 'beta2', 'owned', 'cached-native', 'local-rel'],
  }));
  const runOut = execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--validate', '--write-plugins-json'], { encoding: 'utf8' });
  assert(runOut.includes('6 synced'), `Unexpected:\n${runOut}`);
  assert(runOut.includes('0 validate failed, 0 failed'), `Unexpected:\n${runOut}`);
  assert(runOut.includes('[mirrored]    owned (~/code)'), `owned should mirror directly from ~/code:\n${runOut}`);

  // Verbatim relative symlinks + .in_use excluded + single plugins.json entry
  assert.strictEqual(fs.readlinkSync(path.join(targetDir, 'alpha/.agents/skills/alpha-skill')), '../../skills/alpha-skill');
  assert.strictEqual(fs.readlinkSync(path.join(targetDir, 'cached-native/.agents/skills/cached-skill')), '../../skills/cached-skill');
  assert(!fs.existsSync(path.join(targetDir, 'cached-native/.in_use')));
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(pluginsJson, 'utf8')).entries, [{ path: targetDir }]);
  assert(execFileSync('agy', ['plugin', 'validate', '--strict', path.join(targetDir, 'alpha')], { encoding: 'utf8' }).includes('Validation passed'));

  // TEST 3: Force-moved floating tag + renamed upstream default branch (Item 6)
  git(['tag', '-f', 'v1', alphaSha2], repoAlpha);
  const tagOut = execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--only', 'alpha', '--remote'], { encoding: 'utf8' });
  assert(tagOut.includes('1 synced'));

  execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--only', 'branch-plug', '--remote'], { encoding: 'utf8' });
  git(['branch', '-m', 'main', 'master'], repoBranch);
  writeFile(path.join(repoBranch, '.antigravity-plugin/plugin.json'), JSON.stringify({ name: 'branch-plug', version: '1.1.0', description: 'Renamed to master' }));
  git(['add', '.'], repoBranch);
  git(['commit', '-m', 'bump on master'], repoBranch);
  const branchOut = execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--only', 'branch-plug', '--remote'], { encoding: 'utf8' });
  assert(branchOut.includes('1 synced'), branchOut);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(targetDir, 'branch-plug/.antigravity-plugin/plugin.json'), 'utf8')).version, '1.1.0');

  // TEST 4: Symlink-escaping git-subdir rejected by isInsideReal (Item 4)
  assert.throws(() => execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--only', 'escape-plug', '--remote'], { stdio: 'pipe' }), /Invalid git-subdir/);

  // TEST 5: Unmanaged folder overwrite refusal
  fs.unlinkSync(path.join(targetDir, 'local-rel/.antigravity-synced'));
  assert.throws(() => execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--only', 'local-rel'], { stdio: 'pipe' }), /Refusing to overwrite unmanaged directory/);
  writeFile(path.join(targetDir, 'local-rel/.antigravity-synced'), '');

  // TEST 6: Pre-commit --validate failure preserves previous copy, keeps skills.json, and aborts --prune
  writeFile(path.join(targetDir, 'bad-plug/plugin.json'), JSON.stringify({ name: 'bad-plug', version: '0.9.0' }));
  writeFile(path.join(targetDir, 'bad-plug/.antigravity-synced'), '');
  writeFile(syncCfg, JSON.stringify({
    catalogs: [catDir], targetDir, codeDir: fakeCodeDir, cacheDir,
    pluginsJsonPath: pluginsJson, skillsJsonPath: skillsJson, claudeInstalledPath: claudeInstalledJson,
    only: ['bad-plug'],
  }));
  let valFailOut = '';
  try {
    execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--validate', '--prune', '--write-plugins-json'], { stdio: 'pipe' });
    assert.fail('Expected validation failure exit');
  } catch (err) { valFailOut = err.stdout.toString(); }
  assert(valFailOut.includes('Skipping --prune because one or more plugins failed'));
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(targetDir, 'bad-plug/plugin.json'), 'utf8')).version, '0.9.0');
  assert(JSON.parse(fs.readFileSync(skillsJson, 'utf8')).entries.some((e) => e.path.includes('bad-plug')));

  // TEST 7: Unsupported source logs error to stderr even in --dry-run (Item 8) + excluded names logged (Item 10)
  let badSrcErr = '';
  try {
    execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--only', 'bad-source', '--dry-run'], { stdio: 'pipe' });
    assert.fail('Expected failure for unsupported source');
  } catch (err) { badSrcErr = err.stderr.toString(); }
  assert(badSrcErr.includes('bad-source: unsupported source'), badSrcErr);

  const exclOut = execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--only', 'clickup', '--dry-run'], { encoding: 'utf8' });
  assert(exclOut.includes('Excluded: clickup'), exclOut);

  // TEST 8: Symlinked CLI invocation executes main() cleanly (Item 8)
  const symlinkBin = path.join(tmp, 'sync-antigravity-link');
  fs.symlinkSync(SCRIPT, symlinkBin);
  const symHelp = execFileSync(process.execPath, [symlinkBin, '--help'], { encoding: 'utf8' });
  assert(symHelp.includes('Usage: node scripts/sync-antigravity.mjs'));

  // TEST 9: --all ignores cfg.only, unknown only fails & aborts --prune, clean --prune removes stale mirrors & preserves manual-keep
  writeFile(syncCfg, JSON.stringify({
    catalogs: [catDir], targetDir, codeDir: fakeCodeDir, cacheDir,
    pluginsJsonPath: pluginsJson, skillsJsonPath: skillsJson, claudeInstalledPath: claudeInstalledJson,
    only: ['alpha'],
  }));
  const allDryOut = execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--all', '--exclude', 'bad-source', '--dry-run'], { encoding: 'utf8' });
  assert(allDryOut.includes('Selected: 11 active'), allDryOut);
  assert(allDryOut.includes('Excluded: bad-source, clickup'), allDryOut);

  let unknownErr = '';
  let unknownOut = '';
  try {
    execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--only', 'alpha,no-such-plugin', '--prune', '--dry-run'], { stdio: 'pipe' });
    assert.fail('Expected failure for unknown --only plugin');
  } catch (err) {
    unknownErr = err.stderr.toString();
    unknownOut = err.stdout.toString();
  }
  assert(unknownErr.includes('no-such-plugin: not found in any configured catalog'), unknownErr);
  assert(unknownOut.includes('Skipping --prune because one or more plugins failed'), unknownOut);

  assert(execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--prune', '--dry-run'], { encoding: 'utf8' }).includes('[plan-prune]  beta'));

  const pruneOut = execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--prune'], { encoding: 'utf8' });
  assert(pruneOut.includes('7 pruned'), `Expected 7 pruned:\n${pruneOut}`);
  assert(fs.existsSync(path.join(targetDir, 'alpha')));
  assert(fs.existsSync(path.join(targetDir, 'manual-keep/plugin.json')));

  // TEST 10: Unsafe git ref rejected, failed clone leaves no wedged cache dir, relative plugins.json + dry skills.json
  assert.throws(() => execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--only', 'unsafe-ref', '--remote'], { stdio: 'pipe' }), /Unsafe git ref/);
  try { execFileSync(process.execPath, [SCRIPT, '--config', syncCfg, '--only', 'broken-repo', '--remote'], { stdio: 'pipe' }); } catch {}
  assert(!fs.readdirSync(cacheDir).some((n) => n.startsWith('no-such-repo')));

  const relCfgDir = path.join(tmp, 'rel-config');
  const relPj = path.join(relCfgDir, 'plugins.json');
  writeFile(relPj, JSON.stringify({ entries: [{ path: 'my-plugins' }] }));
  updatePluginsJson(relPj, path.join(relCfgDir, 'my-plugins'));
  assert.strictEqual(JSON.parse(fs.readFileSync(relPj, 'utf8')).entries.length, 1);

  const drySkills = path.join(tmp, 'dry-skills.json');
  writeFile(drySkills, JSON.stringify({ entries: [{ path: '~/.claude/plugins/cache/amh/claude-seo/2.7.1/skills' }] }));
  assert.strictEqual(cleanOverlappingSkillsJson(drySkills, new Set(['claude-seo']), false).length, 1);
  assert.strictEqual(JSON.parse(fs.readFileSync(drySkills, 'utf8')).entries.length, 1);

  console.log('ALL REGRESSION TESTS PASSED');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
