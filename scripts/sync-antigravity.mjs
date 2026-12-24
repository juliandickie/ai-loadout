#!/usr/bin/env node
// Sync opted-in plugins from Claude Code marketplace.json catalogs into Antigravity.
// Zero dependencies (Node.js standard library only).

import crypto from 'node:crypto';
import { execFile as execFileCb, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOME = os.homedir();
const DEFAULT_CATALOG = path.resolve(__dirname, '..');
const DEFAULT_CONFIG = path.join(HOME, '.config', 'antigravity-loadout', 'sync.json');
const DEFAULT_TARGET = path.join(HOME, 'code', 'antigravity-loadout');
const DEFAULT_CODE_DIR = path.join(HOME, 'code');
const CACHE_DIR = path.join(HOME, '.cache', 'antigravity-loadout', 'repos');
const CLAUDE_INSTALLED = path.join(HOME, '.claude', 'plugins', 'installed_plugins.json');
const DEFAULT_PLUGINS_JSON = path.join(HOME, '.gemini', 'config', 'plugins.json');
const DEFAULT_SKILLS_JSON = path.join(HOME, '.gemini', 'config', 'skills.json');
const DEFAULT_EXCLUDES = ['ponytail', 'cloudflare', 'modern-web-guidance', 'clickup'];
const MARKER_FILE = '.antigravity-synced';
const MIRROR_SKIP = new Set(['.git', '.DS_Store', '.in_use', MARKER_FILE]);
const SAFE_NAME = /^[a-z0-9][a-z0-9._-]*$/i;
const CONCURRENCY = 4;

const expandHome = (p) => (typeof p === 'string' && p.startsWith('~/') ? path.join(HOME, p.slice(2)) : p === '~' ? HOME : p || '');
const tildePath = (p) => (p.startsWith(HOME + path.sep) ? '~/' + p.slice(HOME.length + 1) : p);
const parseList = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

export function isInsideReal(base, target) {
  try {
    const realBase = fs.realpathSync.native(base);
    const realTarget = fs.realpathSync.native(target);
    const rel = path.relative(realBase, realTarget);
    return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
  } catch {
    return false;
  }
}

function getGitTimeoutMs() {
  if (process.env.GIT_TIMEOUT_MS === undefined || process.env.GIT_TIMEOUT_MS === '') return 60_000;
  const ms = Number(process.env.GIT_TIMEOUT_MS);
  if (!Number.isFinite(ms) || ms <= 0) throw new Error(`Invalid GIT_TIMEOUT_MS: ${process.env.GIT_TIMEOUT_MS}`);
  return ms;
}

export function normalizeRepoUrl(raw) {
  if (typeof raw !== 'string') return '';
  let s = raw.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\/(?:[^@]+@)?/i, '');
    s = s.replace(/^([^/]+):\d+(\/|$)/, '$1$2');
  } else {
    const scp = s.match(/^[^@]+@([^:]+):(.+)$/);
    if (scp) s = `${scp[1]}/${scp[2]}`;
  }
  return s.replace(/\/+$/, '').replace(/\.git$/i, '').toLowerCase();
}

function assertStringArray(value, fieldName) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || !v.trim())) {
    throw new Error(`Config field "${fieldName}" must be an array of non-empty strings`);
  }
  return value.map((v) => v.trim());
}

function assertOptionalString(value, fieldName) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Config field "${fieldName}" must be a non-empty string`);
  }
  return value.trim();
}

function printHelp() {
  console.log(`Usage: node scripts/sync-antigravity.mjs [options]

Syncs opted-in plugins from Claude Code marketplace.json catalogs into a single
Antigravity plugins folder (default: ~/code/antigravity-loadout).

Options:
  --catalog <path>      Catalog repo or marketplace.json (repeatable)
  --config <path>       Config file (default: ~/.config/antigravity-loadout/sync.json)
  --target <dir>        Synced plugins folder (default: ~/code/antigravity-loadout)
  --only <a,b>          Opt-in plugin names to sync (required unless set in config or --all)
  --exclude <a,b>       Plugin names to skip
  --all                 Sync every non-excluded catalog entry (ignores config "only")
  --remote              Always fetch from git instead of reusing ~/code or Claude cache
  --prune               Remove synced plugins no longer in the configured set
  --validate            Run "agy plugin validate" before publishing each plugin
  --write-plugins-json  Register --target in ~/.gemini/config/plugins.json and clean overlapping skills.json entries
  --dry-run             Show planned actions without running git or writing files
  -h, --help            Show this help`);
}

function parseArgs(argv) {
  const o = { catalogs: [], config: DEFAULT_CONFIG, configExplicit: false, only: [], exclude: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => { if (++i >= argv.length) throw new Error(`Missing value for ${a}`); return argv[i]; };
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === '--catalog') o.catalogs.push(next());
    else if (a === '--config') { o.config = next(); o.configExplicit = true; }
    else if (a === '--target') o.target = next();
    else if (a === '--only') o.only.push(...parseList(next()));
    else if (a === '--exclude') o.exclude.push(...parseList(next()));
    else if (a === '--all') o.all = true;
    else if (a === '--remote') o.remote = true;
    else if (a === '--prune') o.prune = true;
    else if (a === '--validate') o.validate = true;
    else if (a === '--write-plugins-json') o.writePluginsJson = true;
    else if (a === '--dry-run') o.dryRun = true;
    else throw new Error(`Unknown option: ${a}`);
  }
  if (o.all && o.only.length) throw new Error('Cannot combine --all with --only');
  return o;
}

function readJsonObject(filePath, required = false) {
  if (!fs.existsSync(filePath)) {
    if (required) throw new Error(`File not found: ${filePath}`);
    return null;
  }
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Expected a JSON object in ${filePath}`);
  }
  return parsed;
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, filePath);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch {}
    throw err;
  }
}

function loadConfig(opts) {
  const cfg = readJsonObject(path.resolve(expandHome(opts.config)), opts.configExplicit) || {};
  const cfgCatalogs = assertStringArray(cfg.catalogs, 'catalogs');
  const cfgOnly = assertStringArray(cfg.only, 'only');
  const cfgExclude = assertStringArray(cfg.exclude, 'exclude');

  const cliOnly = opts.only.length > 0;
  const onlyList = opts.all ? [] : (cliOnly ? opts.only : (cfgOnly || []));
  if (!onlyList.length && !opts.all) {
    throw new Error('Refusing blanket sync without an allowlist. Set "only" in sync.json, pass --only <a,b>, or pass --all.');
  }

  return {
    catalogs: opts.catalogs.length ? opts.catalogs : (cfgCatalogs?.length ? cfgCatalogs : [DEFAULT_CATALOG]),
    targetDir: path.resolve(expandHome(opts.target || assertOptionalString(cfg.targetDir, 'targetDir') || DEFAULT_TARGET)),
    codeDir: path.resolve(expandHome(assertOptionalString(cfg.codeDir, 'codeDir') || DEFAULT_CODE_DIR)),
    cacheDir: path.resolve(expandHome(assertOptionalString(cfg.cacheDir, 'cacheDir') || CACHE_DIR)),
    pluginsJsonPath: path.resolve(expandHome(assertOptionalString(cfg.pluginsJsonPath, 'pluginsJsonPath') || DEFAULT_PLUGINS_JSON)),
    skillsJsonPath: path.resolve(expandHome(assertOptionalString(cfg.skillsJsonPath, 'skillsJsonPath') || DEFAULT_SKILLS_JSON)),
    claudeInstalledPath: path.resolve(expandHome(assertOptionalString(cfg.claudeInstalledPath, 'claudeInstalledPath') || CLAUDE_INSTALLED)),
    cliOnly,
    onlySet: new Set(onlyList),
    excludeSet: new Set([...(cfgExclude ?? DEFAULT_EXCLUDES), ...opts.exclude]),
  };
}

function loadCatalogs(paths) {
  const entries = [];
  const seen = new Map();
  const duplicates = [];
  for (const raw of paths) {
    const p = path.resolve(expandHome(raw));
    let file = p;
    let root = path.dirname(p);
    if (isDir(p)) {
      root = p;
      const nested = path.join(p, '.claude-plugin', 'marketplace.json');
      file = isFile(nested) ? nested : path.join(p, 'marketplace.json');
    } else if (path.basename(root) === '.claude-plugin') {
      root = path.dirname(root);
    }
    const data = readJsonObject(file, true);
    if (!Array.isArray(data.plugins)) throw new Error(`Missing plugins array in ${file}`);
    const catalogName = data.name || path.basename(root);
    for (const plugin of data.plugins) {
      if (!plugin || typeof plugin.name !== 'string' || !SAFE_NAME.test(plugin.name)) {
        throw new Error(`Invalid plugin name in ${file}: ${JSON.stringify(plugin?.name)}`);
      }
      if (seen.has(plugin.name)) {
        duplicates.push({ name: plugin.name, kept: seen.get(plugin.name), skipped: catalogName });
        continue;
      }
      seen.set(plugin.name, catalogName);
      entries.push({ name: plugin.name, source: plugin.source, catalogName, catalogRoot: root });
    }
  }
  return { entries, duplicates };
}

function compareCacheEntries(a, b) {
  const scopeDiff = (b.scope === 'user' ? 1 : 0) - (a.scope === 'user' ? 1 : 0);
  if (scopeDiff !== 0) return scopeDiff;
  return String(b.lastUpdated || '').localeCompare(String(a.lastUpdated || ''));
}

export function loadClaudeCacheMap(filePath) {
  const map = new Map();
  const data = readJsonObject(filePath, false);
  if (!data || !data.plugins || typeof data.plugins !== 'object') return map;
  for (const [key, list] of Object.entries(data.plugins)) {
    const at = key.lastIndexOf('@');
    const name = at > 0 ? key.slice(0, at) : key;
    const marketplace = at > 0 ? key.slice(at + 1) : '';
    if (!name || !Array.isArray(list)) continue;
    const bucket = map.get(name) || [];
    for (const item of list) {
      if (typeof item?.installPath !== 'string' || !isDir(item.installPath)) continue;
      bucket.push({
        installPath: item.installPath,
        gitCommitSha: String(item.gitCommitSha || ''),
        scope: String(item.scope || ''),
        lastUpdated: String(item.lastUpdated || ''),
        marketplace,
      });
    }
    if (bucket.length) map.set(name, bucket);
  }
  return map;
}

export function findClaudeCacheMatch(cacheMap, entry) {
  const candidates = cacheMap.get(entry.name);
  if (!candidates?.length) return null;
  const reqSha = typeof entry.source?.sha === 'string' ? entry.source.sha.trim().toLowerCase() : '';
  const shaOk = (c) => !reqSha || (c.gitCommitSha && c.gitCommitSha.toLowerCase().startsWith(reqSha));
  const exact = candidates.filter((c) => c.marketplace === entry.catalogName).sort(compareCacheEntries);
  const other = candidates.filter((c) => c.marketplace !== entry.catalogName).sort(compareCacheEntries);
  return [...exact, ...other].find(shaOk)?.installPath || null;
}

export function detectKind(dir) {
  if (
    isFile(path.join(dir, '.antigravity-plugin', 'plugin.json')) ||
    isFile(path.join(dir, '.gemini-plugin', 'plugin.json')) ||
    isFile(path.join(dir, 'plugin.json'))
  ) return 'native';
  if (isFile(path.join(dir, '.claude-plugin', 'plugin.json'))) return 'claude-only';
  return 'none';
}

function gitSync(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    timeout: 10_000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }).trim();
}

async function git(args, cwd, timeoutMs) {
  const { stdout } = await execFile('git', args, {
    cwd,
    encoding: 'utf8',
    timeout: timeoutMs,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  return stdout.trim();
}

function assertSafeGitArg(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().startsWith('-')) {
    throw new Error(`Unsafe git ${label}: ${JSON.stringify(value)}`);
  }
}

function repoCachePath(cacheDir, url) {
  const hash = crypto.createHash('sha256').update(url).digest('hex').slice(0, 12);
  const slug = path.basename(url.replace(/\/+$/, '').replace(/\.git$/i, '')).replace(/[^A-Za-z0-9._-]/g, '_') || 'repo';
  return path.join(cacheDir, `${slug}-${hash}`);
}

async function checkoutGitRepo(cacheDir, url, ref, sha, fetched, timeoutMs) {
  assertSafeGitArg(url, 'url');
  const cleanRef = typeof ref === 'string' ? ref.trim() : '';
  const cleanSha = typeof sha === 'string' ? sha.trim() : '';
  if (cleanRef) assertSafeGitArg(cleanRef, 'ref');
  if (cleanSha) assertSafeGitArg(cleanSha, 'sha');

  const dir = repoCachePath(cacheDir, url);
  fs.mkdirSync(cacheDir, { recursive: true });
  if (!fetched.has(dir)) {
    if (!fs.existsSync(path.join(dir, '.git'))) {
      const tmpClone = `${dir}.clone-${crypto.randomBytes(4).toString('hex')}`;
      try {
        await git(['clone', '--filter=blob:none', '--', url, tmpClone], undefined, timeoutMs);
        fs.rmSync(dir, { recursive: true, force: true });
        fs.renameSync(tmpClone, dir);
      } catch (err) {
        fs.rmSync(tmpClone, { recursive: true, force: true });
        throw err;
      }
    } else {
      await git(['fetch', '--all', '--tags', '--force', '--prune'], dir, timeoutMs);
    }
    fetched.add(dir);
  }

  if (cleanSha) {
    try { await git(['checkout', '--detach', '--force', cleanSha], dir, timeoutMs); }
    catch {
      await git(['fetch', 'origin', cleanSha], dir, timeoutMs);
      await git(['checkout', '--detach', '--force', cleanSha], dir, timeoutMs);
    }
  } else if (cleanRef) {
    try { await git(['checkout', '--detach', '--force', `origin/${cleanRef}`], dir, timeoutMs); }
    catch { await git(['checkout', '--detach', '--force', cleanRef], dir, timeoutMs); }
  } else {
    const candidates = [];
    try { candidates.push(await git(['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'], dir, timeoutMs)); } catch {}
    candidates.push('origin/main', 'origin/master');
    let head = null;
    for (const candidate of candidates) {
      try { await git(['rev-parse', '--verify', candidate], dir, timeoutMs); head = candidate; break; } catch {}
    }
    if (!head) throw new Error(`Could not determine default branch for ${url}`);
    await git(['checkout', '--detach', '--force', head], dir, timeoutMs);
  }
  return dir;
}

export function validatePluginDir(dir, runner = execFileSync) {
  try {
    runner('agy', ['plugin', 'validate', dir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: true };
  } catch (err) {
    const out = err.stdout ? err.stdout.toString('utf8').trim() : '';
    const errOut = err.stderr ? err.stderr.toString('utf8').trim() : '';
    return { ok: false, message: [out, errOut].filter(Boolean).join('\n') || err.message };
  }
}

function mirrorAtomic(srcDir, destDir, beforeCommit) {
  const had = fs.existsSync(destDir);
  if (had && !isFile(path.join(destDir, MARKER_FILE))) {
    throw new Error(`Refusing to overwrite unmanaged directory: ${destDir}`);
  }
  const parent = path.dirname(destDir);
  fs.mkdirSync(parent, { recursive: true });
  const tmp = path.join(parent, `.tmp-${path.basename(destDir)}-${crypto.randomBytes(4).toString('hex')}`);
  const bak = path.join(parent, `.bak-${path.basename(destDir)}-${crypto.randomBytes(4).toString('hex')}`);
  try {
    fs.cpSync(srcDir, tmp, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (s) => !MIRROR_SKIP.has(path.basename(s)),
    });
    fs.writeFileSync(path.join(tmp, MARKER_FILE), '');
    if (beforeCommit) beforeCommit(tmp);
    if (had) fs.renameSync(destDir, bak);
    try { fs.renameSync(tmp, destDir); }
    catch (err) {
      if (had && fs.existsSync(bak)) try { fs.renameSync(bak, destDir); } catch {}
      throw err;
    }
    if (had) fs.rmSync(bak, { recursive: true, force: true });
  } catch (err) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw err;
  }
}

export function findLocalCodeCheckout(entry, codeDir) {
  if (!entry.source || typeof entry.source !== 'object' || entry.source.source !== 'url') return null;
  if (!isDir(codeDir)) return null;
  const wantUrl = normalizeRepoUrl(entry.source.url);
  const slug = path.basename(String(entry.source.url || '').replace(/\/+$/, '').replace(/\.git$/i, ''));
  if (!wantUrl || !slug || !SAFE_NAME.test(slug)) return null;

  const candidate = path.join(codeDir, slug);
  if (!isDir(candidate)) return null;
  let realDir;
  let realCodeDir;
  try {
    realDir = fs.realpathSync.native(candidate);
    realCodeDir = fs.realpathSync.native(codeDir);
  } catch {
    return null;
  }
  if (path.dirname(realDir) !== realCodeDir || !fs.existsSync(path.join(realDir, '.git'))) return null;

  try {
    const originUrl = gitSync(['config', '--get', 'remote.origin.url'], realDir);
    if (normalizeRepoUrl(originUrl) !== wantUrl) return null;

    const wantSha = typeof entry.source.sha === 'string' ? entry.source.sha.trim().toLowerCase() : '';
    const wantRef = typeof entry.source.ref === 'string' ? entry.source.ref.trim() : '';
    if (wantSha) {
      const headSha = gitSync(['rev-parse', 'HEAD'], realDir).toLowerCase();
      if (!headSha.startsWith(wantSha)) return null;
    } else if (wantRef) {
      const branch = gitSync(['rev-parse', '--abbrev-ref', 'HEAD'], realDir);
      let tags = [];
      try { tags = gitSync(['tag', '--points-at', 'HEAD'], realDir).split(/\r?\n/).filter(Boolean); } catch {}
      if (branch !== wantRef && !tags.includes(wantRef)) return null;
    }
  } catch {
    return null;
  }

  return realDir;
}

export function updatePluginsJson(pluginsJsonPath, targetDir) {
  const doc = readJsonObject(pluginsJsonPath, false) || {};
  if (doc.entries !== undefined && !Array.isArray(doc.entries)) {
    throw new Error(`Expected "entries" array in ${pluginsJsonPath}`);
  }
  const baseDir = path.dirname(path.resolve(pluginsJsonPath));
  const entries = Array.isArray(doc.entries) ? [...doc.entries] : [];
  const normTarget = path.resolve(targetDir);

  const alreadyPresent = entries.some((e) => {
    if (typeof e?.path !== 'string' || !e.path.trim()) return false;
    return path.resolve(baseDir, expandHome(e.path)) === normTarget;
  });
  if (!alreadyPresent) entries.push({ path: tildePath(normTarget) });
  writeJsonAtomic(pluginsJsonPath, { ...doc, entries });
}

export function cleanOverlappingSkillsJson(skillsJsonPath, syncedPluginNames, write) {
  const doc = readJsonObject(skillsJsonPath, false);
  if (!doc || !Array.isArray(doc.entries) || !syncedPluginNames.size) return [];
  const removed = [];
  const kept = [];
  for (const entry of doc.entries) {
    const p = typeof entry?.path === 'string' ? entry.path : '';
    const match = p.match(/\.claude\/plugins\/cache\/[^/]+\/([^/]+)\/[^/]+\/skills\/?$/);
    if (match && syncedPluginNames.has(match[1])) removed.push({ plugin: match[1], path: p });
    else kept.push(entry);
  }
  if (removed.length && write) writeJsonAtomic(skillsJsonPath, { ...doc, entries: kept });
  return removed;
}

function listPrunableMirrors(targetDir, keepNames) {
  if (!isDir(targetDir)) return [];
  const out = [];
  for (const ent of fs.readdirSync(targetDir, { withFileTypes: true })) {
    if (!ent.isDirectory() || keepNames.has(ent.name)) continue;
    const dir = path.join(targetDir, ent.name);
    if (isFile(path.join(dir, MARKER_FILE))) out.push({ name: ent.name, dir });
  }
  return out;
}

async function runPool(items, limit, worker) {
  let idx = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (idx < items.length) await worker(items[idx++]);
    })
  );
}

function syncResolvedPlugin(entry, sourceDir, originLabel, ctx) {
  const kind = detectKind(sourceDir);
  if (ctx.dryRun) {
    console.log(`  [plan] ${entry.name} (${originLabel}) -> ${kind}`);
    if (kind === 'native') ctx.summary.mirrored.push(entry.name);
    return;
  }
  if (kind === 'claude-only') {
    ctx.summary.claudeOnly.push({ name: entry.name, sourceDir });
    console.log(`  [claude-only] ${entry.name} (skipped: add .antigravity-plugin/plugin.json or run: agy plugin install "${sourceDir}")`);
    return;
  }
  if (kind !== 'native') {
    ctx.summary.noManifest.push(entry.name);
    console.log(`  [no-manifest] ${entry.name} (skipped)`);
    return;
  }

  const dest = path.join(ctx.targetDir, entry.name);
  let validationErr = null;
  try {
    mirrorAtomic(sourceDir, dest, ctx.validate ? (stagedDir) => {
      const check = validatePluginDir(stagedDir);
      if (!check.ok) { validationErr = check.message; throw new Error('VALIDATION_FAILED'); }
    } : null);
  } catch (err) {
    if (validationErr !== null) {
      ctx.summary.validationFailed.push(entry.name);
      console.error(`  [validate!!]  ${entry.name}: ${validationErr}`);
      return;
    }
    throw err;
  }
  ctx.summary.mirrored.push(entry.name);
  console.log(`  [mirrored]    ${entry.name} (${originLabel}) -> ${dest}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) return printHelp();

  const gitTimeoutMs = getGitTimeoutMs();
  const cfg = loadConfig(opts);
  const { entries, duplicates } = loadCatalogs(cfg.catalogs);
  const claudeCache = opts.remote ? new Map() : loadClaudeCacheMap(cfg.claudeInstalledPath);

  const summary = { mirrored: [], claudeOnly: [], noManifest: [], pruned: [], validationFailed: [], failed: [] };
  const active = [];
  const excluded = [];
  const matchedOnly = new Set();
  for (const e of entries) {
    if (cfg.onlySet.size && !cfg.onlySet.has(e.name)) continue;
    matchedOnly.add(e.name);
    if (cfg.excludeSet.has(e.name)) { excluded.push(e.name); continue; }
    active.push(e);
  }
  for (const name of cfg.onlySet) {
    if (!matchedOnly.has(name)) {
      summary.failed.push({ name, error: 'Not found in any configured catalog' });
      console.error(`  [failed]      ${name}: not found in any configured catalog`);
    }
  }

  console.log(`Catalogs: ${cfg.catalogs.map((c) => path.resolve(expandHome(c))).join(', ')}`);
  console.log(`Target:   ${cfg.targetDir}`);
  console.log(`Selected: ${active.length} active, ${excluded.length} excluded, ${duplicates.length} duplicate catalog entries`);
  if (excluded.length) console.log(`Excluded: ${excluded.join(', ')}`);
  if (opts.dryRun) console.log('Mode:     DRY RUN');
  console.log('');

  const directJobs = [];
  const gitBuckets = new Map();
  for (const entry of active) {
    const localCodeDir = !opts.remote ? findLocalCodeCheckout(entry, cfg.codeDir) : null;
    const cachePath = !opts.remote ? findClaudeCacheMatch(claudeCache, entry) : null;
    if (typeof entry.source === 'string') directJobs.push({ entry, mode: 'local-rel' });
    else if (localCodeDir) directJobs.push({ entry, mode: 'local-code', dir: localCodeDir });
    else if (cachePath) directJobs.push({ entry, mode: 'claude-cache', dir: cachePath });
    else if (entry.source && typeof entry.source === 'object' && typeof entry.source.url === 'string' && (entry.source.source === 'url' || entry.source.source === 'git-subdir')) {
      const list = gitBuckets.get(entry.source.url) || [];
      list.push(entry);
      gitBuckets.set(entry.source.url, list);
    } else {
      summary.failed.push({ name: entry.name, error: 'Unsupported source' });
      console.error(`  [failed]      ${entry.name}: unsupported source`);
    }
  }

  const ctx = { dryRun: Boolean(opts.dryRun), validate: Boolean(opts.validate), targetDir: cfg.targetDir, summary };

  for (const job of directJobs) {
    try {
      if (job.mode === 'local-rel') {
        const dir = path.resolve(job.entry.catalogRoot, job.entry.source);
        if (!isDir(dir) || !isInsideReal(job.entry.catalogRoot, dir)) throw new Error(`Invalid local path: ${job.entry.source}`);
        syncResolvedPlugin(job.entry, dir, 'catalog-local', ctx);
      } else {
        syncResolvedPlugin(job.entry, job.dir, job.mode === 'local-code' ? '~/code' : 'claude-cache', ctx);
      }
    } catch (err) {
      summary.failed.push({ name: job.entry.name, error: err.message });
      console.error(`  [failed]      ${job.entry.name}: ${err.message}`);
    }
  }

  if (opts.dryRun) {
    for (const [url, list] of gitBuckets) {
      for (const e of list) {
        console.log(`  [plan] ${e.name} (git: ${url}) -> remote`);
        summary.mirrored.push(e.name);
      }
    }
  } else {
    const fetched = new Set();
    await runPool([...gitBuckets.entries()], CONCURRENCY, async ([url, list]) => {
      for (const entry of list) {
        try {
          const repoDir = await checkoutGitRepo(cfg.cacheDir, url, entry.source.ref, entry.source.sha, fetched, gitTimeoutMs);
          let sourceDir = repoDir;
          if (entry.source.source === 'git-subdir') {
            if (typeof entry.source.path !== 'string' || !entry.source.path.trim()) throw new Error('git-subdir missing path');
            sourceDir = path.resolve(repoDir, entry.source.path);
            if (!isDir(sourceDir) || !isInsideReal(repoDir, sourceDir)) throw new Error(`Invalid git-subdir: ${entry.source.path}`);
          } else if (entry.source.source !== 'url') {
            throw new Error(`Unsupported source type: ${entry.source.source}`);
          }
          syncResolvedPlugin(entry, sourceDir, 'git', ctx);
        } catch (err) {
          summary.failed.push({ name: entry.name, error: err.message });
          console.error(`  [failed]      ${entry.name}: ${err.message}`);
        }
      }
    });
  }

  const canPrune = Boolean(opts.prune) && !summary.failed.length && !summary.validationFailed.length && !cfg.cliOnly;
  if (opts.prune && !canPrune) {
    const reason = (summary.failed.length || summary.validationFailed.length)
      ? 'one or more plugins failed'
      : '--only narrowed this run';
    console.log(`\nSkipping --prune because ${reason}.`);
  } else if (canPrune) {
    for (const item of listPrunableMirrors(cfg.targetDir, new Set(summary.mirrored))) {
      if (opts.dryRun) console.log(`  [plan-prune]  ${item.name}`);
      else {
        fs.rmSync(item.dir, { recursive: true, force: true });
        summary.pruned.push(item.name);
        console.log(`  [pruned]      ${item.name}`);
      }
    }
  }

  if (!opts.dryRun && opts.writePluginsJson) {
    updatePluginsJson(cfg.pluginsJsonPath, cfg.targetDir);
    console.log(`\nUpdated ${cfg.pluginsJsonPath}`);
  }

  const overlappingSkills = cleanOverlappingSkillsJson(cfg.skillsJsonPath, new Set(summary.mirrored), !opts.dryRun && Boolean(opts.writePluginsJson));
  if (overlappingSkills.length) {
    const verb = (!opts.dryRun && opts.writePluginsJson) ? 'Removed' : 'Overlap in';
    console.log(`${verb} ${cfg.skillsJsonPath}: ${overlappingSkills.map((x) => x.plugin).join(', ')}`);
  }

  if (!opts.dryRun) {
    console.log(`\nDone: ${summary.mirrored.length} synced, ${summary.claudeOnly.length} claude-only skipped, ${summary.pruned.length} pruned, ${summary.validationFailed.length} validate failed, ${summary.failed.length} failed.`);
  }
  if (summary.failed.length || summary.validationFailed.length) process.exitCode = 1;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); }
  catch { return false; }
}

if (isMainModule()) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}
